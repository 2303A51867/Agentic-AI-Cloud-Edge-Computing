import os,httpx
from fastapi import FastAPI,HTTPException
from pydantic import BaseModel
from typing import Optional
app=FastAPI(title="Hybrid Agentic Allocation Engine",version="1.0")
class Request(BaseModel):
    task: dict
    telemetry: dict
    benchmark: Optional[dict] = None

def policy(task,telemetry,benchmark=None):
    trace=[]; eligible=[]; size=float(task.get("dataSizeMb",1)); mem=float(task.get("memoryRequirementMb",256)); limit=float(task.get("latencyRequirementMs",100)); priority=task.get("priority","Medium")
    for n in telemetry["nodes"]:
        free=n["memoryTotalMb"]*(1-n["memoryUsage"]/100); reasons=[]
        if not n["available"]: reasons.append("unavailable")
        if n["cpuUsage"]>=90: reasons.append("CPU safety threshold exceeded")
        if free<mem: reasons.append("insufficient free memory")
        ok=not reasons; trace.append({"stage":"Observe","node":n["kind"],"cpu":n["cpuUsage"],"memory":n["memoryUsage"],"latencyMs":n["networkLatencyMs"],"eligible":ok,"constraints":reasons})
        if ok:
            lw=.60 if priority=="High" or limit<=50 else .35
            penalty=18 if size>500 and n["kind"]=="Edge" else 0
            score=n["cpuUsage"]*.35+n["memoryUsage"]*.25+min(n["networkLatencyMs"],500)/500*100*lw*2+penalty
            benchmark_penalty=0.0
            benchmark_used=False
            if benchmark and benchmark.get("source")=="latest_valid_cpu_benchmark":
                cloud_tp=benchmark.get("cloudAverageThroughput")
                edge_tp=benchmark.get("edgeAverageThroughput")
                if isinstance(cloud_tp,(int,float)) and isinstance(edge_tp,(int,float)) and cloud_tp>0 and edge_tp>0:
                    fastest=max(cloud_tp,edge_tp)
                    node_tp=cloud_tp if n["kind"]=="Cloud" else edge_tp
                    benchmark_penalty=(fastest-node_tp)/fastest*10
                    score+=benchmark_penalty
                    benchmark_used=True
            eligible.append((score,n));trace.append({"stage":"Reason","node":n["kind"],"score":round(score,2),"latencyWeight":lw,"capacityPenalty":penalty,"benchmarkPenalty":round(benchmark_penalty,2),"benchmarkUsed":benchmark_used})
    if not eligible: raise ValueError("No node satisfies availability, CPU and memory constraints.")
    meeting=[x for x in eligible if x[1]["networkLatencyMs"]<=limit]
    chosen=min(meeting or eligible,key=lambda x:x[0])[1]
    why=f"{chosen['kind']} passed hard availability, CPU and memory checks. CPU {chosen['cpuUsage']}%, memory {chosen['memoryUsage']}%, network latency {chosen['networkLatencyMs']} ms. Weighted scoring considered task priority, latency requirement and resource pressure."
    trace.append({"stage":"Act","destination":chosen["kind"],"action":"dispatch"})
    return chosen["kind"],why,trace
async def advisory(task,dest,trace):
    if os.getenv("LLM_ENABLED","false").lower()!="true" or not os.getenv("LLM_BASE_URL"): return None
    try:
        payload={"model":os.getenv("LLM_MODEL",""),"messages":[{"role":"system","content":"Explain the supplied deterministic allocation in at most two sentences. Do not change the selected destination or invent metrics."},{"role":"user","content":f"Task={task}; destination={dest}; evidence={trace}"}],"temperature":0.1}
        async with httpx.AsyncClient(timeout=8) as c:
            x=await c.post(os.getenv("LLM_BASE_URL").rstrip("/")+"/chat/completions",json=payload,headers={"Authorization":"Bearer "+os.getenv("LLM_API_KEY","local-dev")});x.raise_for_status();return x.json()["choices"][0]["message"]["content"].strip()
    except Exception:return None
@app.get("/health")
def health():return {"status":"ok","mode":"hybrid","llmEnabled":os.getenv("LLM_ENABLED","false").lower()=="true","policy":"hard constraints + live resource scoring + verified benchmark scoring; LLM advisory only"}
@app.post("/decide")
async def decide(req:Request):
    try: dest,why,trace=policy(req.task,req.telemetry,req.benchmark)
    except Exception as e:raise HTTPException(422,str(e))
    extra=await advisory(req.task,dest,trace)
    return {"destination":dest,"explanation":why+((" LLM advisory: "+extra) if extra else ""),"trace":trace,"llmAdvisoryUsed":bool(extra),"decisionMode":"hybrid","benchmarkUsed":any(x.get("benchmarkUsed",False) for x in trace)}
