# Jaanch

Compare medical test prices at hospitals and labs in Indore, book a slot, and find free checkup camps. "Jaanch" is a working name.

**All hospitals, prices, ratings and camps in this repo are invented samples.**

## Run it

    pip install -r requirements.txt
    uvicorn backend.main:app --reload

Open http://localhost:8000. The sign-in code appears on screen in development. The private console is at `/#console`, key `dev-admin`.

With PostgreSQL: `docker compose up --build`. Tests: `python -m pytest`.

## What is where

| Path | What it does |
| --- | --- |
| `backend/main.py` | FastAPI: catalogue, slots, OTP sign-in, bookings, camps, console |
| `frontend/` | The web app, plain HTML and JavaScript, no build step |
| `frontend/store.js` | Uses the API when the server runs, or a browser-only demo without it |
| `backend/make_seed.py` | Regenerates the sample data in `frontend/seed.json` |
| `tests/` | API tests, including eight people racing for one seat |

## Rules built in

- Prices not checked for 60 days disappear from patients' results.
- A booking keeps the price the patient saw. If the price changed, the booking is refused.
- The database allows each seat in a slot once, so double booking is impossible.
- Codes expire in 5 minutes and lock after 5 wrong tries.
- Distance is worked out on the phone. Location is never sent to the server.
- Patients can delete their bookings and number.

## Before real patients use it

1. Connect an SMS or WhatsApp provider in `send_message()`. Production sign-in returns an error until you do.
2. Set `APP_ENV=production`, `SECRET_KEY`, `ADMIN_KEY` and `DATABASE_URL`. Sample hospitals are then not loaded into a new database. Always start production with an empty database.
3. Add real centres and prices in the console, with their permission.
4. Serve it over HTTPS. Browsers block location without it.
5. Choose a map tile provider with a service agreement. OpenStreetMap's public tiles are for light use.
6. Replace the single console key with named staff logins, and rate-limit `/api/otp` per IP address at your proxy.
7. Add database migrations (Alembic) and backups.
8. Get a healthcare lawyer to review the consent text, privacy notice and hospital agreement.

Not included yet: online payment, live Google ratings, hospital logins, and automatic discovery of camps.
