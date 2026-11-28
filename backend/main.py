"""CampusPulse API: users, events, registrations.
Experiment assignment/exposure/conversion live in Flagsmith, NOT here."""
import os, uuid
from dotenv import load_dotenv
load_dotenv()
from datetime import datetime, timedelta, timezone
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

if os.getenv("MONGO_URI"):
    from pymongo import MongoClient
    db = MongoClient(os.environ["MONGO_URI"])[os.getenv("MONGO_DB", "campuspulse")]
else:
    import mongomock  # in-memory fallback so the demo runs with zero setup
    db = mongomock.MongoClient()["campuspulse"]

app = FastAPI(title="CampusPulse API")
app.add_middleware(CORSMiddleware, allow_origins=os.getenv("CORS_ORIGINS", "*").split(","),
                   allow_methods=["*"], allow_headers=["*"])

# (title, category, tags, venue, capacity, days_from_now) -- dates interleave categories on purpose
SEED = [
    ("Intro to LLMs Workshop", "AI/ML", ["ai", "llm", "python"], "Lab 301", 60, 1),
    ("Inter-Department Cricket Cup", "Sports", ["cricket", "team"], "Main Ground", 120, 2),
    ("Cultural Night: Rang Tarang", "Cultural", ["dance", "music"], "Auditorium", 300, 3),
    ("React + Vite Crash Course", "Web Development", ["react", "frontend"], "Seminar Hall", 80, 4),
    ("Campus Photowalk", "Photography", ["photo", "outdoor"], "Library Lawn", 40, 5),
    ("CodeSprint 2026", "Coding Competitions", ["dsa", "contest"], "Lab 204", 100, 6),
    ("Computer Vision Bootcamp", "AI/ML", ["cv", "opencv"], "Lab 302", 50, 7),
    ("Football League Trials", "Sports", ["football"], "Turf Ground", 60, 8),
    ("Folk Music Evening", "Cultural", ["music", "folk"], "Open Air Theatre", 200, 9),
    ("FastAPI Backend Workshop", "Web Development", ["python", "api"], "Lab 105", 70, 10),
    ("Portrait Photography Masterclass", "Photography", ["portrait", "lighting"], "Studio B", 30, 11),
    ("Competitive Programming Bootcamp", "Coding Competitions", ["dsa", "cp"], "Lab 204", 90, 12),
    ("Hackathon Kickoff: Build with AI", "AI/ML", ["hackathon", "ai"], "Innovation Hub", 150, 13),
    ("Badminton Open", "Sports", ["badminton"], "Indoor Court", 48, 14),
]

class UserIn(BaseModel):
    name: str
    department: str
    interests: list[str]
    simulated: bool = False  # simulated traffic is always distinguishable

class RegIn(BaseModel):
    user_id: str
    event_id: str

@app.on_event("startup")
def startup():
    try:
        db.registrations.create_index([("user_id", 1), ("event_id", 1)], unique=True)
    except Exception:
        pass
    if db.events.count_documents({}) == 0:
        now = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)
        db.events.insert_many([{
            "event_id": f"evt-{i+1:02d}", "title": t, "category": c, "tags": tags,
            "description": f"{t}: open to all students. Bring your laptop/ID where relevant.",
            "date": (now + timedelta(days=d)).isoformat(), "venue": v, "capacity": cap,
            "organizer_id": "club-demo", "status": "published"}
            for i, (t, c, tags, v, cap, d) in enumerate(SEED)])

@app.get("/health")
def health():
    return {"ok": True}

@app.post("/users", status_code=201)
def create_user(u: UserIn):
    doc = {"user_id": ("sim-" if u.simulated else "usr-") + uuid.uuid4().hex[:12],
           "name": u.name, "department": u.department, "interests": u.interests,
           "simulated": u.simulated, "created_at": datetime.now(timezone.utc).isoformat()}
    db.users.insert_one(dict(doc))
    return doc

def _public(ev):
    ev = {k: v for k, v in ev.items() if k != "_id"}
    ev["spots_left"] = max(0, ev["capacity"] - db.registrations.count_documents({"event_id": ev["event_id"]}))
    return ev

@app.get("/events")
def list_events(user_id: str | None = None, ranking: str = "chronological"):
    events = [_public(e) for e in db.events.find({"status": "published"})]
    events.sort(key=lambda e: e["date"])  # Variant A: chronological
    if ranking == "personalized" and user_id:  # Variant B: rank by stated interests
        user = db.users.find_one({"user_id": user_id}) or {}
        interests = set(user.get("interests", []))
        score = lambda e: 2 * (e["category"] in interests)
        events.sort(key=lambda e: (-score(e), e["date"]))
    return events

@app.get("/events/{event_id}")
def get_event(event_id: str):
    ev = db.events.find_one({"event_id": event_id})
    if not ev:
        raise HTTPException(404, "Event not found")
    return _public(ev)

@app.post("/registrations", status_code=201)
def register(r: RegIn):
    if not db.users.find_one({"user_id": r.user_id}):
        raise HTTPException(404, "Unknown user")
    ev = db.events.find_one({"event_id": r.event_id})
    if not ev:
        raise HTTPException(404, "Unknown event")
    if db.registrations.find_one({"user_id": r.user_id, "event_id": r.event_id}):
        raise HTTPException(409, "Already registered")
    if db.registrations.count_documents({"event_id": r.event_id}) >= ev["capacity"]:
        raise HTTPException(409, "Event is full")
    reg_id = "reg-" + uuid.uuid4().hex[:12]
    try:
        db.registrations.insert_one({"registration_id": reg_id, "user_id": r.user_id,
            "event_id": r.event_id, "status": "confirmed",
            "created_at": datetime.now(timezone.utc).isoformat()})
    except Exception:
        raise HTTPException(409, "Already registered")
    return {"registration_id": reg_id, "status": "confirmed"}

@app.get("/users/{user_id}/registrations")
def my_events(user_id: str):
    ids = [r["event_id"] for r in db.registrations.find({"user_id": user_id})]
    return [_public(e) for e in db.events.find({"event_id": {"$in": ids}})]
