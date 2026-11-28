# CampusPulse — Toggle Wars (Track 01: Test Something Real)

A campus event discovery app with one **Flagsmith Experimentation** A/B test:
**does an interest-ranked event feed increase registrations vs. a chronological feed?**

## The experiment
| Item | Value |
|---|---|
| Flag | `personalized_event_feed` (multivariate) |
| Control (A) | value `chronological` — events sorted by date |
| Variation (B) | value `personalized`, key `personalized` — events ranked by the student's selected interests |
| Primary metric | `event_registered` per unique exposed user (conversion rate) |
| Other events | `feed_viewed`, `event_card_clicked`, `event_details_viewed` |

## How I used Flagsmith
- Multivariate flag with keyed variations; experiment created in Flagsmith with a 50/50 split.
- Frontend: `@flagsmith/flagsmith` with `enableEvents: true`. Flow: `identify(user_id)` → `getExperimentFlag()` (records the exposure) → render feed → `trackEvent()`.
- `event_registered` fires only **after the backend confirms** a registration, using the same identity as the exposure. Failed or duplicate attempts never fire it.
- Events are flushed after each conversion (`flushEvents()`).
- Results are read from Flagsmith's Experimentation results page (exposed identities, conversion rate per variation, lift, uncertainty), not from this app's database. The simulator's printed tally is only a sanity check.

## Simulated traffic (disclosure)
`simulator/simulate.py` generates **simulated** visitors (ids `sim-…`, `simulated=true` in the DB). Each one goes through the real API and the Flagsmith SDK; no totals are inserted directly. The simulator's click/registration probabilities are **our assumptions**, so the results show the pipeline works end to end, not a real-world effect.

## Setup
**1. Flagsmith:** create a project/environment, connect the warehouse, create the multivariate flag above (give **every** variation a key), create a metric on the event `event_registered` (case-sensitive), create the experiment (50/50) and start it.
**2. Backend**
```
cd backend && python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env        # optional: set MONGO_URI; empty = in-memory demo DB
uvicorn main:app --reload
```
**3. Frontend**
```
cd frontend && cp .env.example .env   # set VITE_FLAGSMITH_ENV_KEY (client-side key)
npm install && npm run dev            # http://localhost:5173
```
**4. Simulator**
```
cd simulator && pip install -r requirements.txt
export FLAGSMITH_ENV_KEY=ser.xxxx API_URL=http://localhost:8000   # server-side key, keep private
python simulate.py 200 42
```

## Results
_Fill in from Flagsmith after the run:_ exposed users A/B, conversions A/B, conversion rate, lift, win probability. Report uncertainty honestly; do not claim a winner without evidence.

## Limitations
Simulated behaviour model; small sample; single metric; one interest-based ranking rule; demo identity (no real auth).

## Stack
React + Vite + Tailwind (CDN), FastAPI, MongoDB (mongomock fallback), Flagsmith JS + Python SDKs.
