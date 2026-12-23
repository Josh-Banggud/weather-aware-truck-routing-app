# Weather-Aware Truck Routing

A React + Django web app that helps a truck driver pick the safest route. It compares three route
options by the forecast wind, rain and snow **at the time the truck will reach each point**, applies
load-weight rules, and recommends a route that balances weather risk against travel time.

- **Live app:** https://weather-aware-truck-routing-app-omega.vercel.app
- **API docs (Swagger):** https://truck-routing-api-c3ik.onrender.com/api/docs/ (free tier: the
  first request after a quiet spell can take up to a minute while the server wakes up)

- **Frontend:** React 19, TypeScript, Vite, MapLibre GL, TanStack Query, Zustand, Tailwind CSS
- **Backend:** Django 5.2, Django REST Framework, drf-spectacular (OpenAPI)
- **Data:** TomTom Routing (truck mode) and Search, Open-Meteo forecasts, OpenFreeMap tiles

## How it works

```
React (Vercel) ──/api/*──▶ Django (Render)
                            ├─ routing:  TomTom truck routing (3 options)
                            ├─ sampling: checkpoints every 10/25/50 mi + ETA from route timing
                            ├─ weather:  Open-Meteo hourly forecast at each checkpoint's ETA
                            ├─ risk:     thresholds + load rules → level per checkpoint
                            └─ ranking:  No Travel → Severe → High miles → avg risk → time
```

1. **Routes.** TomTom is asked for the fastest truck route plus alternatives, using the load as the
   vehicle weight. Near-duplicate alternatives (≥85% shared road) are dropped. If fewer than three
   distinct routes remain, the app forces a detour through a via-point to the left or right of the
   main route. Detours that double back on themselves, or are more than 50% slower, are rejected.
2. **Checkpoints.** A checkpoint is placed every 10, 25 or 50 miles (user's choice), plus one at the
   destination. Each checkpoint's ETA comes from TomTom's own elapsed time along the route, so slow
   city stretches and fast interstates are both reflected.
3. **Weather at ETA.** Open-Meteo hourly data is read at each checkpoint's ETA. Wind is
   interpolated between hours. Rain and snow are hourly totals, so they come from the hour that
   contains the ETA. "Rain" includes showers.
4. **Risk.** Each checkpoint takes the worst level across wind, rain and snow. Then the load rules
   can raise that level, never lower it. See the boundary choices below.
5. **Risk miles.** Each checkpoint stands for the road halfway to its neighbours, so "Severe miles"
   is a real distance that barely changes with the sampling interval. Average risk is
   distance-weighted (Low = 0 … No Travel = 4).
6. **Recommendation.** Routes are ranked strictly in the brief's order, with one addition in front:
   **fewest No Travel miles**, then fewest Severe miles, fewest High miles, lowest average risk,
   shortest time. Each losing route shows the deciding reason, for example "34 fewer Severe-risk
   miles, at the cost of 22 min more driving". If every route crosses No Travel conditions, the app
   says so.
7. **Heatmap.** The backend covers a circle around all three routes (centred on them, reaching
   the farthest route point plus 20%, at least 50 miles) with a grid of up to 150 points, and
   builds a 0–48 hour severity grid in one response. The map clips the field to that circle and
   outlines it. The area is fixed rather than following the map view, because every grid point
   costs a weather API call. Open-Meteo's free tier allows about 10,000 calls a day per IP
   address, so the grid is capped and forecasts are cached for 3 hours. If the limit is reached,
   the API answers 503 with a clear "usage limit" message instead of a generic error. The frontend draws each hour as a tiny image that the
   GPU smooths. Moving the slider only swaps that image, so scrubbing and playback stay smooth.
   Truck markers show where each route would be at the slider's time.

### Risk boundary choices

The brief's table has ranges that share an edge (rain "0.10–0.25" and "0.25–0.50"). Here, a value
exactly on an edge always belongs to the **higher** level. The one exception is where the brief says
"No Travel" starts strictly above a value (">1.00", ">3.0"):

| Condition | Low | Moderate | High | Severe | No Travel |
|---|---|---|---|---|---|
| Wind (mph) | < 25 | 25 – <35 | 35 – <45 | 45 – <55 | ≥ 55 |
| Rain (in/hr) | < 0.10 | 0.10 – <0.25 | 0.25 – <0.50 | 0.50 – 1.00 | > 1.00 |
| Snow (in/hr) | < 0.5 | 0.5 – <1.0 | 1.0 – <2.0 | 2.0 – 3.0 | > 3.0 |

Load rules: wind 45–54 mph with a load over 30,000 lb → No Travel. Wind 35–44 mph with a load over
40,000 lb → Severe. Risk uses **sustained** wind, as the brief specifies; gusts are shown alongside.
All of these boundaries are covered by tests in
[backend/tests/unit/test_risk.py](backend/tests/unit/test_risk.py).

### Other assumptions
- The heatmap slider starts at the departure hour, so "+0 h" is when the truck leaves.
- Times are shown in the viewer's local time zone.
- Forecasts reach about 14 days ahead. Checkpoints beyond that are marked "No forecast" and kept out
  of the risk totals, and the app shows a warning.
- Checkpoint weather is read at a point rounded to 0.05° (about 3.5 mi), which is finer than the
  weather models themselves. This lets overlapping routes share forecast requests.

## Project structure

```
backend/
  config/                 Django project; settings split into base / local / production / test
  domain/                 Pure Python business rules (no Django, no HTTP): risk, sampling,
                          forecast interpolation, recommendation, route diversity, heatmap grid
  integrations/           One adapter per outside API (TomTom, OSRM fallback, Open-Meteo)
  apps/trips/services/    Orchestration: plan_trip(), build_heatmap()
  apps/trips/api/         HTTP layer: serializers (also generate the OpenAPI schema), views
  tests/                  unit (domain), integration (adapters with mocked HTTP), api
frontend/src/
  app/                    App shell, providers, responsive layout
  features/trip-form/     Form, autocomplete, validation (zod mirrors backend rules)
  features/routes/        Recommendation banner, route cards, checkpoint table
  features/map/           MapLibre map, GeoJSON builders, heatmap raster
  features/forecast/      0–48 h slider, playback, truck-position timeline
  shared/api/             fetch client + types generated from the backend's OpenAPI schema
```

## API

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/geocode/?q=` | Place autocomplete |
| POST | `/api/trips/plan/` | Plan 3 routes with checkpoints, risk and recommendation |
| GET | `/api/trips/{plan_id}/heatmap/` | Corridor severity grid, hours 0–48 |
| GET | `/api/health/` | Liveness check |
| GET | `/api/docs/` | Swagger UI (OpenAPI schema at `/api/schema/`) |

## Running locally

Requires Python 3.12+ and Node 20+.

```bash
# Backend (http://127.0.0.1:8000)
cd backend
python -m venv .venv
.venv/Scripts/activate            # Windows; on macOS/Linux: source .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env              # add TOMTOM_API_KEY for truck routing
python manage.py runserver

# Frontend (http://localhost:5173, proxies /api to Django)
cd frontend
npm install
npm run dev
```

Without a `TOMTOM_API_KEY`, the app falls back to the public OSRM demo server (car profile) and
Open-Meteo place search, and shows a warning that the routes aren't truck-aware.

### Quality checks

```bash
cd backend && ruff check . && ruff format --check . && mypy && pytest
cd frontend && npm run lint && npm run test && npm run build
npm run gen:api   # regenerate TypeScript types after changing backend serializers
```

GitHub Actions runs all of these on every push and pull request.

## Deployment (free tier)

- **Backend → Render.** New → Blueprint → this repo, which reads [render.yaml](render.yaml). Then set
  `TOMTOM_API_KEY` in the service's environment.
- **Frontend → Vercel.** Import the repo with root directory `frontend`.
  [frontend/vercel.json](frontend/vercel.json) rewrites `/api/*` to the Render URL; update it if
  Render gives the service a different hostname.
- Render's free tier sleeps after 15 minutes idle. An uptime monitor that calls `/api/health/` every
  10 minutes keeps it awake, and the UI shows a "server waking up" note on slow first requests.
- No Redis is needed: the backend uses a file cache by default. Set `REDIS_URL` to use Redis
  instead.
