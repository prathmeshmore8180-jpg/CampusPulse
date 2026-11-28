
"""Reproducible simulated traffic for CampusPulse.

Simulated users go through the real API and Flagsmith experiment.
The behaviour probabilities are assumptions, not real student research.
"""

import os
import random
import sys
import time
import requests

from flagsmith import EventProcessorConfig, Flagsmith

API = os.getenv("API_URL", "http://localhost:8000")
FLAG = "personalized_event_feed"

PROFILES = {
    "AI/ML": ["AI/ML", "Coding Competitions"],
    "Web Development": ["Web Development", "AI/ML"],
    "Photography": ["Photography", "Cultural"],
    "Sports": ["Sports", "Cultural"],
    "Coding Competitions": ["Coding Competitions", "Web Development"],
    "Cultural": ["Cultural", "Photography"],
}

# Assumed synthetic behaviour probabilities
P_CLICK_MATCH = 0.80
P_CLICK_OTHER = 0.10
P_REGISTER = 0.55

# Give the asynchronous event sender time to process each event.
EVENT_PAUSE = 0.20


def track_safely(fs, event_name, uid):
    fs.track_event(event_name, identifier=uid)
    time.sleep(EVENT_PAUSE)


def main(n=200, seed=42):
    if not os.getenv("FLAGSMITH_ENV_KEY"):
        raise RuntimeError("FLAGSMITH_ENV_KEY is not set.")

    rnd = random.Random(seed)
    session = requests.Session()

    fs = Flagsmith(
        environment_key=os.environ["FLAGSMITH_ENV_KEY"],
        enable_events=True,
        event_processor_config=EventProcessorConfig(max_buffer_items=1),
    )

    stats = {
        "personalized": {"users": 0, "registered": 0},
        "chronological": {"users": 0, "registered": 0},
    }

    try:
        for i in range(n):
            kind = rnd.choice(list(PROFILES))
            interests = PROFILES[kind]

            response = session.post(
                f"{API}/users",
                json={
                    "name": f"Sim {i} ({kind})",
                    "department": "CSE (AI&ML)",
                    "interests": interests,
                    "simulated": True,
                },
                timeout=15,
            )
            response.raise_for_status()
            user = response.json()
            uid = user["user_id"]

            # This records the experiment exposure.
            flag = fs.get_experiment_flag(FLAG, identifier=uid)
            variant = getattr(flag, "value", None)

            if variant not in ("personalized", "chronological"):
                print(f"Skipping {uid}: invalid experiment assignment {variant!r}")
                continue

            time.sleep(EVENT_PAUSE)

            feed_response = session.get(
                f"{API}/events",
                params={"user_id": uid, "ranking": variant},
                timeout=15,
            )
            feed_response.raise_for_status()
            feed = feed_response.json()

            track_safely(fs, "feed_viewed", uid)

            s = stats[variant]
            s["users"] += 1

            for ev in feed[:rnd.randint(3, 5)]:
                matches = ev["category"] in interests
                click_probability = P_CLICK_MATCH if matches else P_CLICK_OTHER

                if rnd.random() < click_probability:
                    track_safely(fs, "event_card_clicked", uid)
                    track_safely(fs, "event_details_viewed", uid)

                    if rnd.random() < P_REGISTER:
                        registration = session.post(
                            f"{API}/registrations",
                            json={
                                "user_id": uid,
                                "event_id": ev["event_id"],
                            },
                            timeout=15,
                        )

                        if registration.status_code == 201:
                            track_safely(fs, "event_registered", uid)
                            s["registered"] += 1
                        else:
                            print(
                                f"Registration not counted for {uid}: "
                                f"HTTP {registration.status_code}"
                            )
                        break

        # Allow the last asynchronous event request to finish.
        time.sleep(3)

    finally:
        session.close()

    print("\nSIMULATED local tally (sanity check only):")
    print("Flagsmith dashboard remains the experiment source of truth.")

    for variant, s in stats.items():
        rate = 100 * s["registered"] / max(1, s["users"])
        print(
            f"  {variant:13s} users={s['users']:4d} "
            f"registered={s['registered']:4d} rate={rate:.1f}%"
        )


if __name__ == "__main__":
    users = int(sys.argv[1]) if len(sys.argv) > 1 else 200
    seed = int(sys.argv[2]) if len(sys.argv) > 2 else 42
    main(users, seed)
