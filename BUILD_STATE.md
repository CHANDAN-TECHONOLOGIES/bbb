# BUILD_STATE.md — Multi-Business SaaS Platform

_Last updated: Phase 3 (phone-based identity, demo-data purge, deployment readiness)._

## Stack
- **Frontend:** React 19 + TypeScript + Vite + Tailwind CSS 3 + react-router-dom + recharts + lucide-react (`frontend/`)
- **Backend:** FastAPI + SQLAlchemy 2 + Pydantic v2 (`backend/`)
- **DB:** PostgreSQL on Supabase (`backend/.env` → `DATABASE_URL`, SSL required). SQLite fallback for tests (`tests/conftest.py`) and local dev (`docker-compose.yml`); Alembic tracks schema changes
- **Auth:** JWT (HS256) access tokens + rotating refresh tokens (SHA-256 hashed, `refresh_tokens` table), bcrypt password hashing, `user_type`-based portals
- **Payments:** Razorpay-ready (`/api/payments/order`, `/verify`, `/webhook`) — test mode when keys absent
- **AI:** Gemini wrapper in `app/services/ai.py` — degrades gracefully without `GEMINI_API_KEY`

## Portals & routes
| Portal | Frontend routes | Backend |
|---|---|---|
| Company (super admin + employees) | `/company`, `/company/manage`, `/company/employee` | `/api/company/*` |
| Business owner | `/business`, `/business/manage` | `/api/business/*` |
| Business employee | `/business/employee` | reuses `/api/business/*` scoped by token |
| People (public + customers) | `/`, `/discover`, `/business/:slug`, `/account`, `/qr/:code` | `/api/people/*` |

## Completed (Phase 1)
- [x] Project scaffold (backend + frontend)
- [x] DB models: users, categories, plans, businesses, subscriptions, payments, invoices, catalog_items, dine_tables, orders, bookings, reviews, qr_codes, notifications, audit_logs
- [x] Auth: register (person/business owner), login, `/me`; JWT; role-based guards
- [x] Seed: super admin (`admin@platform.com` / `Admin@123`), 8 categories, 3 plans
- [x] Company API: categories, plans, businesses approve/suspend, employees, payments, stats, revenue report
- [x] Business API: register (auto trial subscription), profile, catalog CRUD, orders/bookings status, employees, QR codes, reviews, subscription/plans
- [x] People API: discovery w/ filters, public business page, orders, bookings, reviews, QR resolve, notifications
- [x] Payments API: Razorpay order create + signature verify + webhook
- [x] AI service stubs: sentiment, review summary, reply suggestion, insights
- [x] Frontend: landing, login (4 portals), business registration, all dashboards, public discovery + business pages, account page, QR redirect
- [x] Tests: `backend/tests/test_api.py` — 4 passing; manual E2E verified (register→approve→catalog→order→booking→review→discover)
- [x] QR scan tracking (`scan_count`, `last_scanned_at`) + `/api/business/analytics`
- [x] Favorites (`/api/people/favorites*`) + UI heart + account tab
- [x] File uploads `/api/uploads` (local `backend/uploads`, swap for Supabase Storage in prod)
- [x] Auto-invoice creation on successful payment verification
- [x] **QR table ordering loop**: `dine_tables` + per-table QR → guest orders → pay-first (`awaiting_payment`→`placed`) → staff see table label → waiter scans QR to mark served → table freed. Endpoints: `/api/business/tables*`, `/api/people/tables/{code}/status|serve`, `POST /api/people/orders` accepts `table_code`. Verified live E2E.
- [x] Supabase Postgres migration for `dine_tables` + order columns (manual ALTER; Alembic still pending)
- [x] **Gemini AI agent** (`gemini-3.5-flash-lite`, key in `backend/.env`): `/api/business/ai/suggest-items` (category-aware menu/item suggestions), `/api/business/ai/insights` (stats→recommendations), `/api/business/ai/chat` (BizPilot copilot), review sentiment/reply
- [x] **Location**: `latitude/longitude` on businesses; MapPicker (Leaflet + OpenStreetMap) in business profile; `/api/people/geo/search` Nominatim proxy; `/api/people/businesses?lat&lng&radius_km` distance-sorted nearby search; "Near me" button in Discover; Google Maps directions link on business pages
- [x] **Per-category themes**: `src/lib/themes.ts` — distinct gradient/emoji/chip per category on Discover + public pages

## Completed (Phase 2)
- [x] Persistent mobile sessions: `/api/auth/refresh` rotates refresh tokens, `/api/auth/logout` revokes, frontend auto-refreshes on 401 and stores `refresh_token` in localStorage
- [x] Employee dashboard upgrade: live summary cards (open orders, payments to confirm, bookings, revenue today), order/booking filters, customer name/phone/notes, elapsed time, richer status actions, manual sync
- [x] Business order/booking payloads now include `customer_name`, `customer_phone`, and booking `item_name`
- [x] `/api/business/dashboard` returns operational stats (`open_orders`, `pending_payments`, `revenue_today`, `upcoming_bookings`, `low_stock_items`, corrected `orders_today`/`bookings_today` to mean today)
- [x] Company admin business deletion: `POST /api/company/businesses/delete` (single or bulk, requires `confirm: "DELETE"`), cascades business-owned data, deactivates owner/employee accounts, revokes refresh tokens, writes audit log
- [x] Company Businesses tab: row checkboxes, select-all, per-row Delete, bulk Delete selected with typed confirmation and member/order/booking counts
- [x] Deployment readiness: `backend/Dockerfile`, `frontend/Dockerfile` + `nginx.conf`, `docker-compose.prod.yml`, `.dockerignore` files, `frontend/.env.example`, `DEPLOYMENT.md`
- [x] Alembic baseline rewritten to create the initial schema for fresh databases; `refresh_tokens` migration applied to Supabase (`9e508bf1f031`)
- [x] Tests: 9 passing (`test_api.py`) including refresh rotation/logout and admin business deletion

## Completed (Phase 3)
- [x] Phone-first identity: `app/core/phones.py` normalizes Indian/international numbers; `app/services/identity.py` enforces one phone = one account across customers, business owners and employees
- [x] Registration requires phone (`RegisterIn.phone`, `BusinessRegisterIn.phone`, `EmployeeCreateIn.phone`, `CompanyEmployeeCreateIn.phone`); all store normalized `+<country><number>`
- [x] Login accepts email OR phone (`LoginIn.email` is free-text; `@` → email lookup, otherwise phone lookup with legacy-format fallback)
- [x] `PUT /api/auth/me` now normalizes + uniqueness-checks phone changes (excludes self)
- [x] `users.phone` has a DB unique index; Alembic `b8c9d0e1f2a3` adds `is_demo` flags, backfills seeded demo rows, normalizes existing phones and dedupes before creating the unique index — applied to Supabase
- [x] Demo-data purge: `GET /api/company/demo-data` (preview counts/lists) + `POST /api/company/demo-data/delete` (`confirm: "DELETE"`, super-admin only) hard-deletes all `is_demo` businesses and `is_demo` user accounts with full FK cascade; protected accounts (super admin / company staff / owners of real businesses) are skipped
- [x] Seed marks demo owners, demo businesses and `customer@test.com` as `is_demo` with normalized phones (`SEED_DEMO=false` still supported)
- [x] Company admin "Demo data" tab: preview of demo businesses/accounts + related row counts, typed-DELETE purge button
- [x] Frontend: login accepts email or mobile; register-person/business/employee forms require `type="tel"` mobile fields; business employee form now actually renders the phone input
- [x] Tests: 11 passing including phone login, cross-role phone conflict and demo-data purge

## Pending / next steps
- [x] Alembic configured (`backend/alembic` + `alembic.ini`); baseline creates schema for fresh DBs, existing databases are stamped with `python -m alembic stamp head`, future changes use `revision --autogenerate` + `upgrade head`
- [ ] Per-category dedicated modules/themes beyond generic catalog (rooms, tables, batches, doctors as first-class entities)
- [x] Razorpay subscription checkout + webhook activation in UI (server-priced checkout, SDK callback, idempotent verification and subscription renewal)
- [ ] File upload (Supabase Storage) for logos/photos — currently URL fields
- [ ] Real QR scan analytics counter
- [x] Favorites list for people
- [x] Company invoice listing (`GET /api/company/invoices`); PDF generation remains available as a follow-up
- [x] Refresh tokens / token rotation / logout revocation (`refresh_tokens` table)
- [x] Rate limiting, HTTPS headers, security headers, production secret/database validation, restricted CORS methods/headers
- [x] Payment verification is owner-scoped, amount/status checked, idempotent, and Razorpay capture is confirmed server-side when live keys are configured
- [x] Deploy: Dockerfiles + `docker-compose.prod.yml` + `DEPLOYMENT.md` (Postgres, API, nginx-served frontend)

## Run
```bash
# Backend
cd backend && python -m venv .venv && .venv/Scripts/pip install -r requirements.txt
.venv/Scripts/python -m alembic upgrade head                 # create schema for a fresh DB / apply changes
.venv/Scripts/python -m app.seed                              # admin, categories, plans (+ demo data unless SEED_DEMO=false)
.venv/Scripts/python -m uvicorn app.main:app --reload --port 8000

# Frontend
cd frontend && npm install && npm run dev   # http://localhost:5173

# Postgres (optional, production-like)
docker compose up -d db
# then set DATABASE_URL=postgresql+psycopg2://saas:saas@localhost:5432/saasplatform in backend/.env
```

## API endpoints (summary)
- `POST /api/auth/register|login|refresh|logout`, `GET /api/auth/me`, `PUT /api/auth/me`, `POST /api/auth/change-password`
- `/api/company/categories|plans|businesses|businesses/delete|demo-data|demo-data/delete|employees|payments|invoices|stats|reports/revenue|modules|subscription-payments (+/{id}/confirm|/{id}/reject)`
- `/api/business/register|me (GET/PUT)|dashboard|catalog|tables|orders (+confirm-payment/reject-payment)|bookings|employees|employee-roles|qr|reviews|subscription|subscription/checkout|plans|ai/*`
- `/api/people/categories|businesses|businesses/{slug}|qr/{code}|tables/{code}/status|tables/{code}/serve (staff JWT only)|orders (+claim-paid/cancel/track)|bookings (+cancel)|reviews|notifications|favorites|geo/search|ai/chat|businesses/{slug}/estimate`
- `/api/payments/config|order|verify|upi/claim|webhook`
- `/api/qr/info|{code}.png|business/{slug}.png|upi.png` — backend-generated QR PNGs (segno)
- `GET /api/health`

## DB tables
`users, refresh_tokens, business_categories, subscription_plans, businesses, subscriptions, payments, invoices, catalog_items, dine_tables, orders, bookings, reviews, qr_codes, notifications, audit_logs`

## Known issues / notes
- Owner account stays `pending` until admin approves business (intentional).
- `POST /api/people/orders` returns `{order, payment, upi?}`; stock is checked at order time and deducted only on `placed` (services/stock.py), restored on cancel
- UPI flow: business sets `upi_vpa`/`upi_payee_name` in Profile → order response includes `upi.intent_url` + `upi.qr_url` → customer pays in UPI app → `POST /orders/{id}/claim-paid` → staff sees "payment claimed" in Orders tab → `confirm-payment` releases order + deducts stock + invoices; `reject-payment` lets customer retry
- `catalog_items.prep_time_minutes` feeds `POST /api/people/businesses/{slug}/estimate` (ETA shown in cart bar); customer AI assistant at `POST /api/people/ai/chat` (BizPilot widget on business pages)
- `awaiting_payment` orders auto-cancel when a new order is placed for the same table (abandoned checkouts don't block)
- Table serve endpoint requires a staff JWT of that business; employees advance orders through role-based dashboard actions.
- Business employees currently share owner endpoints; module-level restriction enforced via `role` in UI/backend permission map (`app/services/permissions.py`).
- DB is Supabase Postgres (backend/.env); tests use sqlite via tests/conftest.py.
- `GET /api/company/businesses` uses query param `status_filter` (not `status`).
- Login is portal-scoped: `portal` = admin|business|customer enforced server-side; dedicated routes `/login/admin|business|customer`.
- Identity is phone-unique: one phone number can belong to only one account across all user types; login identifier may be email or phone. Demo/seeded rows carry `is_demo` and can be purged from Company → Demo data.
- Login rate limit: 20 FAILED attempts / 5 min / IP (in-memory; success resets).
- Security headers middleware on all API responses (nosniff, DENY framing, referrer/permissions policy).
- Employee dashboard: mobile-first card UI, 10s live polling, payment-confirm queue for cashier/manager, order/booking filters, customer contact + notes, role-based status actions.
- Mobile sessions: access token (24h default) + rotating refresh token (30d default); frontend retries once after `/api/auth/refresh` on 401. Deleting/suspending a business revokes member refresh tokens.
- PWA: manifest + icons in frontend/public; mobile bottom tab bar on people pages; location captured at customer login (`localStorage bizplatform_geo`) powers auto near-me.
- Phone scanning: set `PUBLIC_BASE_URL=http://<LAN-IP>:5173` in backend/.env, run backend `--host 0.0.0.0`, Vite `server.host=true` (already set). For production set `PUBLIC_BASE_URL` to the real domain and deploy with `docker-compose.prod.yml` or Vercel (see `DEPLOYMENT.md`).
- Company UPI subscriptions: `COMPANY_UPI_VPA=9353597251@ybl` — businesses choose "UPI (direct to company)" at checkout, get a QR + `upi://` intent, tap "I've paid" (`POST /api/payments/upi/claim`), and the super admin confirms in Company → Payments → Subscription payments (`/api/company/subscription-payments/{id}/confirm`).
- Vercel deploy: backend root dir `backend` (entry `main.py` → `app.main:app`, NullPool auto-enabled via `VERCEL` env), frontend root dir `frontend` with `VITE_API_URL=https://<backend>.vercel.app`. Uploaded files are read-only on serverless (uploads return 503 — use object storage for production).
