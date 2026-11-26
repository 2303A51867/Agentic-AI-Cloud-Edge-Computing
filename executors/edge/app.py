import os
import time
import hashlib
from pathlib import Path

from fastapi import FastAPI
from pydantic import BaseModel

app = FastAPI(title="Advanced Container Workload Executor")

CGROUP = Path("/sys/fs/cgroup")
_previous_cpu = None
_previous_time = None


class Payload(BaseModel):
    task: dict


def read_number(path):
    try:
        return int(path.read_text().strip())
    except (OSError, ValueError):
        return None


def resource_metrics():
    global _previous_cpu, _previous_time

    now = time.monotonic()
    cpu_stat = {}

    try:
        for line in (CGROUP / "cpu.stat").read_text().splitlines():
            key, value = line.split()
            cpu_stat[key] = int(value)
    except (OSError, ValueError):
        pass

    usage = cpu_stat.get("usage_usec")
    cpu_percent = None

    if usage is not None and _previous_cpu is not None:
        elapsed = now - _previous_time
        if elapsed > 0:
            cpu_percent = round(
                max(0, usage - _previous_cpu) /
                (elapsed * 1_000_000) * 100,
                2
            )

    if usage is not None:
        _previous_cpu = usage
        _previous_time = now

    memory_bytes = read_number(CGROUP / "memory.current")

    try:
        memory_limit_raw = (CGROUP / "memory.max").read_text().strip()
    except OSError:
        memory_limit_raw = "max"

    memory_limit = None
    if memory_limit_raw != "max":
        try:
            memory_limit = int(memory_limit_raw)
        except ValueError:
            pass

    memory_used_mb = (
        round(memory_bytes / 1048576, 2)
        if memory_bytes is not None else None
    )

    memory_limit_mb = (
        round(memory_limit / 1048576, 2)
        if memory_limit is not None else None
    )

    try:
        meminfo = {}
        for line in Path("/proc/meminfo").read_text().splitlines():
            key, value = line.split(":", 1)
            meminfo[key] = int(value.strip().split()[0])

        host_total_mb = round(meminfo["MemTotal"] / 1024, 2)
        host_available_mb = round(meminfo["MemAvailable"] / 1024, 2)
        host_memory_percent = round(
            (host_total_mb - host_available_mb) /
            host_total_mb * 100, 2
        )
    except (OSError, ValueError, KeyError, ZeroDivisionError):
        host_total_mb = None
        host_available_mb = None
        host_memory_percent = None

    memory_percent = (
        round(memory_bytes / memory_limit * 100, 2)
        if memory_bytes is not None and memory_limit else None
    )

    return {
        "cpuUsage": cpu_percent,
        "cpuUsageUnit": "percent_of_one_cpu_core",
        "cpuCumulativeUsec": usage,
        "memoryUsedMb": memory_used_mb,
        "memoryLimitMb": memory_limit_mb,
        "memoryUsage": (
            memory_percent if memory_percent is not None
            else host_memory_percent
        ),
        "memoryTotalMb": (
            memory_limit_mb if memory_limit_mb is not None
            else host_total_mb
        ),
        "memoryAvailableMb": host_available_mb,
        "memoryLimitUnlimited": memory_limit is None,
        "monitoring": "cgroup_v2"
    }


@app.get("/health")
def health():
    return {
        "status": "ok",
        "node": os.getenv("NODE_KIND", "Executor"),
        "simulation": True,
        "resources": resource_metrics()
    }


@app.get("/metrics")
def metrics():
    return {
        "node": os.getenv("NODE_KIND", "Executor"),
        "available": True,
        **resource_metrics()
    }


@app.post("/execute")
def execute(p: Payload):
    task = p.task
    before = resource_metrics()

    data_size = max(1.0, float(task.get("dataSizeMb", 1)))

    # One actual SHA-256 operation per reported work unit.
    iterations = max(10000, min(1000000, int(data_size * 1000)))

    data = (
        str(task.get("name", "task")) +
        str(task.get("type", ""))
    ).encode()

    start = time.perf_counter()

    for i in range(iterations):
        data = hashlib.sha256(
            data + i.to_bytes(8, byteorder="big")
        ).digest()

    duration_ms = (time.perf_counter() - start) * 1000
    after = resource_metrics()

    seconds = duration_ms / 1000
    throughput = round(iterations / seconds, 2) if seconds > 0 else 0

    return {
        "node": os.getenv("NODE_KIND", "Executor"),
        "status": "completed",
        "durationMs": round(duration_ms, 3),
        "workUnits": iterations,
        "iterationsCompleted": iterations,
        "throughputUnitsPerSecond": throughput,
        "workloadType": "CPU-bound SHA-256 iterative benchmark",
        "resultDigest": hashlib.sha256(data).hexdigest()[:16],
        "simulation": True,
        "resourceBefore": before,
        "resourceAfter": after,
        "note": "Measured local Docker CPU workload; results depend on host resources and are not production cloud benchmarks."
    }
