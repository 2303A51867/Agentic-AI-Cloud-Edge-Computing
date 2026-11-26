# Agentic AI Cloud–Edge Task Allocation — Advanced Hybrid MVP

## Architecture
- React/Vite/Recharts dashboard
- Express API + MongoDB persistence
- Python FastAPI hybrid agent: hard constraints + weighted resource scoring; optional LLM explanation only
- Separate Cloud and Edge FastAPI executor containers
- Docker Compose orchestration

**Honesty note:** Cloud/Edge are local container simulations. Resource telemetry is simulated; executor duration is measured local synthetic-workload time, not a production cloud/edge benchmark.

## Run
Install Docker Desktop, open this folder in VS Code, start Docker Desktop, then run in the project root:
```bash
docker compose up --build
```
Open http://localhost:5173. API http://localhost:5000/api/health. Agent docs http://localhost:8000/docs.
Stop with Ctrl+C, then `docker compose down`. `docker compose down -v` also deletes the database volume.

## Optional LLM advisory
The deterministic policy always controls destination selection. To enable an OpenAI-compatible explanation endpoint, copy `.env.example` to `.env`, set `LLM_ENABLED=true`, `LLM_BASE_URL`, `LLM_API_KEY`, and `LLM_MODEL`, then restart. Ollama can expose an OpenAI-compatible endpoint. If unavailable, the policy explanation is used.

## API
GET `/api/health`, `/api/resources`, `/api/tasks`, `/api/metrics`, `/api/agent/health`; POST `/api/tasks`.

## Report experiments
Run the same task set against hybrid, cloud-only and edge-only baselines. Record repetitions and describe these as local simulation results, not real-world infrastructure benchmarks.
