import logging
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .core.config import get_settings
from .routers import health, allocation, routing, quantum, reoptimize, runs, analytics, cities

logging.basicConfig(level=logging.INFO)
log = logging.getLogger("fleetiq")

app = FastAPI(
    title="FleetIQ API",
    version="0.2.0",
    description="Fleet allocation, VRP routing, QUBO/QAOA simulation, reoptimization, and Supabase persistence.",
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=get_settings().cors_list,
    allow_origin_regex=r"^https://fleet-iq-two(?:-[a-z0-9-]+)?\.vercel\.app$",
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)
for r in (health, allocation, routing, quantum, reoptimize, runs, analytics, cities):
    app.include_router(r.router)


@app.exception_handler(Exception)
async def unhandled(_, exc: Exception):
    log.exception("Unhandled error")
    return JSONResponse({"detail": "Internal server error"}, status_code=500)
