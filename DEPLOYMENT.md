# Deployment guide

## Local development

```bash
# backend
cd backend
python -m venv .venv
.venv/Scripts/python -m pip install -r requirements.txt   # Windows
# source .venv/bin/activate                                # macOS/Linux
cp .env.example .env
python -m app.seed
python -m alembic upgrade head
uvicorn app.main:app --reload --port 8000

# frontend
cd frontend
npm install
npm run dev
```

Frontend: http://localhost:5173 · API: http://localhost:8000

## Production with Docker Compose

Requires Docker Desktop/Engine and a strong `SECRET_KEY`.

```bash
cp backend/.env.example backend/.env   # optional for non-Docker deploys
SECRET_KEY="$(python -c 'import secrets; print(secrets.token_urlsafe(48))')" \
FRONTEND_URL="https://app.example.com" \
PUBLIC_BASE_URL="https://app.example.com" \
CORS_ORIGINS="https://app.example.com" \
docker compose -f docker-compose.prod.yml up -d --build
```

The stack exposes the app on `http://localhost:8080` by default (`WEB_PORT` to change).

What happens on API startup:

1. `alembic upgrade head` applies migrations.
2. `app.seed` creates the super admin, categories and subscription plans.
3. `SEED_DEMO=false` prevents demo businesses in production.

Important production env vars:

- `SECRET_KEY` — required, must not be the default.
- `DATABASE_URL` — PostgreSQL DSN (compose sets this automatically).
- `ENVIRONMENT=production` — enables strict checks.
- `FRONTEND_URL`, `PUBLIC_BASE_URL`, `CORS_ORIGINS` — set to the real public domain.
- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` — required for live payments.
- `REFRESH_TOKEN_EXPIRE_DAYS` — mobile session lifetime (default 30 days).

## Database migrations

```bash
cd backend
python -m alembic revision --autogenerate -m "describe change"
python -m alembic upgrade head
```

For an existing database that was created before Alembic, stamp the baseline once:

```bash
python -m alembic stamp head
```

## Mobile / PWA

The frontend is installable (`manifest.webmanifest`, icons, mobile tab bar). Sessions use short-lived access tokens plus rotating refresh tokens stored in `localStorage`, so users stay signed in on mobile without repeated logins. Clearing site data or changing devices requires signing in again.

For a permanent public URL, put the `web` service behind HTTPS (reverse proxy/load balancer) and set `FRONTEND_URL`, `PUBLIC_BASE_URL` and `CORS_ORIGINS` to that domain. QR codes use `PUBLIC_BASE_URL`.

## Deploying to Vercel (frontend + backend)

Two Vercel projects are used: one for the React frontend, one for the FastAPI backend.

### 1. Backend (FastAPI)

1. In Vercel, **Add New → Project** and import this repository.
2. Set **Root Directory** to `backend`.
3. Framework preset: **FastAPI** (auto-detected via `main.py` → `app.main:app`).
4. Set environment variables (Production):

   | Variable | Value |
   |---|---|
   | `DATABASE_URL` | Your Supabase Postgres DSN (`postgresql+psycopg2://...`) |
   | `SECRET_KEY` | `python -c "import secrets; print(secrets.token_urlsafe(48))"` |
   | `ENVIRONMENT` | `production` |
   | `CORS_ORIGINS` | `https://<your-frontend>.vercel.app` |
   | `FRONTEND_URL` | `https://<your-frontend>.vercel.app` |
   | `PUBLIC_BASE_URL` | `https://<your-frontend>.vercel.app` |
   | `COMPANY_UPI_VPA` | `9353597251@ybl` |
   | `COMPANY_UPI_PAYEE_NAME` | `BizPlatform` |
   | `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` | Live Razorpay keys (optional; UPI works without) |
   | `SEED_DEMO` | `false` |

5. Deploy. The backend URL will be `https://<project>.vercel.app`.
6. Run migrations once against the production database:

   ```bash
   cd backend
   DATABASE_URL="<prod dsn>" python -m alembic upgrade head
   DATABASE_URL="<prod dsn>" SEED_DEMO=false python -m app.seed
   ```

Notes for serverless:

- `NullPool` is used when `VERCEL=1` so connections don't exhaust Supabase limits.
- `/uploads/*` is read-only on Vercel — file uploads return `503`. For production
  image uploads, swap `app/api/uploads.py` for Supabase Storage or another object store.
- QR images (`/api/qr/...`) are generated in-memory and work fine on serverless.

### 2. Frontend (React + Vite)

1. Add a second Vercel project, **Root Directory** = `frontend`.
2. Framework preset: **Vite** (auto-detected).
3. Set build environment variable:

   | Variable | Value |
   |---|---|
   | `VITE_API_URL` | `https://<your-backend>.vercel.app` |

4. Deploy. `VITE_API_URL` is baked in at build time — redeploy if the backend URL changes.

### 3. Subscription payments via company UPI

Businesses pay subscriptions directly to `9353597251@ybl`:

- Business dashboard → Subscription → choose **UPI (direct to company)** → pick a plan.
- A QR code + `upi://` intent link is shown; money goes straight to the company VPA.
- The business taps **"I've paid — notify company"** (marks the payment `claimed`).
- Company admin → **Payments** tab → **Subscription payments to confirm** → **Confirm**
  activates/extends the subscription. **Reject** marks it failed.

Razorpay remains available as an alternative method when keys are configured.
