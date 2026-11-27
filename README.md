# FleetIQ — Quantum-Inspired Fleet Management & Route Optimization

FleetIQ is an enterprise-grade fleet operations control tower built with **Next.js (TypeScript, Tailwind CSS, Shadcn UI)**, **FastAPI**, **OR-Tools**, **Qiskit Aer**, and **Supabase (PostgreSQL + Auth + RLS)**.

## Features Implemented

### Frontend (Next.js App Router + TypeScript + Tailwind + Shadcn UI)
- **Dashboard (`/`)**: Live fleet readiness KPIs, interactive Hyderabad Leaflet map with vehicle-specific routes, recent persisted optimization runs inspector, and one-click Hyderabad demo seeding.
- **Vehicles (`/vehicles`)**: Complete CRUD, inline status updates (`Available`, `On Route`, `Maintenance`, `Broken Down`), search/filtering, and Hyderabad hub presets.
- **Drivers (`/drivers`)**: Complete CRUD, availability management, and 1-driver-per-vehicle assignment respecting the `drivers_one_per_vehicle` PostgreSQL constraint.
- **Deliveries (`/deliveries`)**: Complete CRUD, status lifecycle (`Pending`, `Assigned`, `In Transit`, `Completed`, `Cancelled`), priority filtering, Hyderabad zone presets, and bulk CSV import.
- **Route Optimization (`/optimization`)**:
  - **VRP Routing**: OR-Tools capacitated multi-vehicle VRP with priority drop-penalties, optional deadlines, fuel & cost estimation, interactive Leaflet map with vehicle filters, automatic PostgreSQL persistence, and **Apply Assignments to Live Fleet**.
  - **Smart Allocation**: OR-Tools CP-SAT priority-weighted capacity assignment.
  - **What-If Simulator**: Non-destructive disruption simulations (`vehicle_breakdown`, `vehicle_unavailable`, `new_delivery`, `cancel_delivery`, `reassign_delivery`) preserving `Completed`/`In Transit` locked deliveries with Before/After map diff.
- **Quantum Engine (`/quantum`)**: Honest QUBO + QAOA local Qiskit Aer simulation compared side-by-side against Exact Brute-Force and OR-Tools CP-SAT on the identical discretized instance.
- **Analytics (`/analytics`)**: Real aggregated metrics from `GET /analytics/summary`, Recharts distance/status charts, and persisted run inspection (`GET /runs/{id}`).
- **Settings (`/settings`)**: Dispatcher profile, fuel/speed/service/currency defaults (`app_settings`), Hyderabad demo dataset loader/cleaner, and live system diagnostics.
- **Authentication (`/login`)**: Supabase email/password Sign In & Sign Up with SSR middleware protection.

### Backend (FastAPI + OR-Tools + Qiskit + Supabase PostgREST Repository)
- `GET /health` — Service health check
- `POST /allocation/run` — OR-Tools CP-SAT allocation (+ optional run persistence)
- `POST /routing/optimize` — OR-Tools CVRP routing with baseline comparison (+ persistence to `optimization_runs`, `routes`, `route_stops`, `vehicle_assignments`)
- `POST /quantum/run` — QUBO + QAOA (Aer simulator) vs Exact vs CP-SAT benchmark (+ persistence)
- `POST /reoptimize` — Pure-function What-If disruption simulation (+ persistence)
- `GET /runs` & `GET /runs/{id}` — List & inspect persisted optimization runs scoped by user JWT
- `POST /runs/{id}/apply` — Apply a persisted routing/allocation plan to live `deliveries` and `vehicles`
- `GET /analytics/summary` — Real-time fleet, delivery, and optimization KPIs aggregated via authenticated user JWT

## Quantum Honesty Notes
- QAOA runs on a **local classical Qiskit Aer simulator**. No quantum hardware is used and **no quantum speed-up is claimed**.
- Instances are capped (`<= 4` deliveries, `<= 3` vehicles, `<= 16` qubits after slack bits). Larger requests are rejected honestly without fabricated results.
- QAOA may return suboptimal or infeasible outputs; `qaoa_optimality_gap_pct` and `violations` are reported verbatim.

## Prerequisites
- **Python 3.11+** (Dockerfile uses `python:3.11-slim`; tested with Python 3.11 compatibility & Python 3.13 locally)
- **Node.js 20+** and **npm**
- A **Supabase** project

## 1. Supabase Setup
1. Create a project at [supabase.com](https://supabase.com).
2. In the **SQL Editor**, run `supabase/migrations/0001_init.sql`, then run `supabase/seed.sql`.
3. In **Project Settings → API**:
   - Copy **Project URL** and **anon public key** into `frontend/.env.local` and `backend/.env`.
   - Copy **JWT Secret** into `backend/.env` as `SUPABASE_JWT_SECRET`.
4. Never place the `service_role` key in the frontend or commit real secrets.

## 2. Backend Setup (Local)
```bash
cd backend
python3 -m venv venv
source venv/bin/activate          # Windows: venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env              # Fill in SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_JWT_SECRET
uvicorn app.main:app --reload --port 8000
```
- Swagger UI: `http://localhost:8000/docs`
- Health: `http://localhost:8000/health`

## 3. Frontend Setup (Local)
```bash
cd frontend
npm install
cp .env.example .env.local        # Fill in NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY
npm run dev
```
Open `http://localhost:3000`, create an account or sign in, and click **Load Hyderabad Demo Data** on the Dashboard or Settings page.

## 4. Running Tests & Verification
### Backend Tests (Unit + Integration + Python 3.11 AST Check)
```bash
cd backend
./venv/bin/python -m pytest -v
```

### Frontend Typecheck, Lint & Production Build
```bash
cd frontend
npm run typecheck
npm run lint
npm run build
```

## Deployment Notes (Not Deployed Automatically)
- **Backend**: Render using `backend/Dockerfile` (`python:3.11-slim`), setting `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_JWT_SECRET`, and `CORS_ORIGINS`.
- **Frontend**: Vercel with root directory `frontend/` and `NEXT_PUBLIC_*` environment variables.
