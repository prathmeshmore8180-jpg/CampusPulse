
import { useEffect, useState } from 'react';
import { api } from './api';
import { identify, getVariant, track, flush } from './flagsmith';

const DEPTS = [
  'CSE (AI&ML)',
  'Computer Engineering',
  'IT',
  'Mechanical',
  'Electronics'
];

const INTERESTS = [
  'AI/ML',
  'Web Development',
  'Photography',
  'Sports',
  'Coding Competitions',
  'Cultural'
];

const fmt = (d) =>
  new Date(d).toLocaleString([], {
    dateStyle: 'medium',
    timeStyle: 'short'
  });

// ---------------- ONBOARDING ----------------

function Onboarding({ onDone }) {
  const [name, setName] = useState('');
  const [dept, setDept] = useState(DEPTS[0]);
  const [picked, setPicked] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const toggle = (interest) => {
    setPicked((previous) =>
      previous.includes(interest)
        ? previous.filter((item) => item !== interest)
        : [...previous, interest]
    );
  };

  const ok = name.trim() && picked.length >= 2 && !loading;

  const submit = async () => {
    setLoading(true);
    setError('');

    try {
      await onDone({
        name: name.trim(),
        department: dept,
        interests: picked
      });
    } catch (e) {
      setError('Could not reach the server. Is the backend running?');
      setLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto mt-16 bg-white p-6 rounded-2xl shadow">
      <h1 className="text-2xl font-bold">CampusPulse</h1>

      <p className="text-slate-500 mb-4">
        Discover. Connect. Participate.
      </p>

      <input
        className="w-full border rounded p-2 mb-3"
        placeholder="Your name"
        value={name}
        onChange={(e) => setName(e.target.value)}
      />

      <select
        className="w-full border rounded p-2 mb-3"
        value={dept}
        onChange={(e) => setDept(e.target.value)}
      >
        {DEPTS.map((d) => (
          <option key={d} value={d}>{d}</option>
        ))}
      </select>

      <p className="text-sm mb-2">Pick at least 2 interests:</p>

      <div className="flex flex-wrap gap-2 mb-4">
        {INTERESTS.map((interest) => (
          <button
            type="button"
            key={interest}
            onClick={() => toggle(interest)}
            className={`px-3 py-1 rounded-full border text-sm ${picked.includes(interest)
                ? 'bg-indigo-600 text-white'
                : 'bg-white'
              }`}
          >
            {interest}
          </button>
        ))}
      </div>

      {error && (
        <p className="text-red-600 text-sm mb-2">{error}</p>
      )}

      <button
        type="button"
        disabled={!ok}
        onClick={submit}
        className="w-full bg-indigo-600 text-white rounded p-2 disabled:opacity-40"
      >
        {loading ? 'Please wait…' : 'Continue'}
      </button>
    </div>
  );
}

// ---------------- EVENT CARD ----------------

function EventCard({ ev, onOpen }) {
  return (
    <button
      type="button"
      onClick={() => onOpen(ev)}
      className="text-left bg-white rounded-xl shadow p-4 hover:shadow-md transition"
    >
      <span className="text-xs bg-indigo-100 text-indigo-700 rounded px-2 py-0.5">
        {ev.category}
      </span>

      <h3 className="font-semibold mt-2">{ev.title}</h3>

      <p className="text-sm text-slate-500">
        {fmt(ev.date)} · {ev.venue}
      </p>

      <p className="text-xs text-slate-400 mt-1">
        {ev.spots_left} spots left
      </p>
    </button>
  );
}

// ---------------- EVENT DETAILS ----------------

function Detail({ ev, onClose, onRegister, msg, busy }) {
  return (
    <div
      className="fixed inset-0 bg-black/40 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl p-6 max-w-md w-full"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-xl font-bold">{ev.title}</h2>

        <p className="text-sm text-slate-500 mb-2">
          {ev.category} · {fmt(ev.date)} · {ev.venue}
        </p>

        <p className="mb-2">{ev.description}</p>

        <p className="text-sm mb-4">
          Capacity {ev.capacity} · {ev.spots_left} left
        </p>

        {msg && (
          <p className="text-sm mb-3 text-indigo-700">{msg}</p>
        )}

        <div className="flex gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => onRegister(ev)}
            className="flex-1 bg-indigo-600 text-white rounded p-2 disabled:opacity-40"
          >
            {busy ? 'Please wait…' : 'Register'}
          </button>

          <button
            type="button"
            onClick={onClose}
            className="border rounded p-2"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------- MAIN APPLICATION ----------------

export default function App() {
  const [user, setUser] = useState(() =>
    JSON.parse(localStorage.getItem('cp_user') || 'null')
  );

  const [variant, setVariant] = useState(null);
  const [events, setEvents] = useState([]);
  const [mine, setMine] = useState([]);
  const [tab, setTab] = useState('feed');
  const [open, setOpen] = useState(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('All');
  const [err, setErr] = useState('');

  // ---------------- FLAGSMITH EXPERIMENT ----------------

  useEffect(() => {
    if (!user) return;

    let cancelled = false;

    (async () => {
      try {
        setErr('');

        // 1. Identify student in Flagsmith
        await identify(user.user_id);

        if (cancelled) return;

        // 2. Evaluate experiment and record exposure
        const v = getVariant();

        if (!v) {
          setErr(
            'Flagsmith flag "personalized_event_feed" is missing, disabled or has unexpected values. Check the flag, its variation keys and your client-side key.'
          );
          return;
        }

        setVariant(v);

        // 3. Fetch the assigned feed
        const feed = await api.events(user.user_id, v);

        if (cancelled) return;

        setEvents(feed);

        // 4. Track feed view
        track('feed_viewed', { variant: v });

        // 5. Flush pending Flagsmith events
        await flush();

        if (cancelled) return;

        // 6. Load student's registrations
        setMine(await api.mine(user.user_id));

      } catch (e) {
        if (!cancelled) {
          setErr(e.message);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [user]);

  // ---------------- STUDENT ONBOARDING ----------------

  async function onboard(profile) {
    const u = await api.createUser(profile);

    localStorage.setItem('cp_user', JSON.stringify(u));
    setUser(u);
  }

  // ---------------- EVENT INTERACTIONS ----------------

  function openEvent(ev) {
    track('event_card_clicked', {
      event_id: ev.event_id
    });

    track('event_details_viewed', {
      event_id: ev.event_id
    });

    setMsg('');
    setOpen(ev);
  }

  // ---------------- EVENT REGISTRATION ----------------

  async function register(ev) {
    if (busy) return;

    setBusy(true);
    setMsg('');

    try {
      // Backend confirms registration first
      await api.register(user.user_id, ev.event_id);

      // Track conversion only after successful registration
      track('event_registered', {
        event_id: ev.event_id
      });

      // Send conversion event to Flagsmith
      await flush();

      setMsg('Registered! See it in My Events.');

      // Refresh feed and registrations
      setEvents(await api.events(user.user_id, variant));
      setMine(await api.mine(user.user_id));

    } catch (e) {
      // Failed registrations are never counted as conversions
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  }

  // ---------------- USER SWITCH ----------------

  function switchUser() {
    localStorage.removeItem('cp_user');
    location.reload();
  }

  // ---------------- RENDER ----------------

  if (!user) {
    return <Onboarding onDone={onboard} />;
  }

  const shown = events.filter(
    (event) =>
      (cat === 'All' || event.category === cat) &&
      event.title.toLowerCase().includes(q.toLowerCase())
  );

  return (
    <div className="max-w-4xl mx-auto p-4">

      {/* HEADER */}

      <header className="flex items-center justify-between mb-4">
        <h1 className="text-2xl font-bold">CampusPulse</h1>

        <div className="text-sm text-slate-500">
          {user.name} · feed: <b>{variant ?? '…'}</b>

          <button
            type="button"
            className="underline ml-2"
            onClick={switchUser}
          >
            switch user
          </button>
        </div>
      </header>

      {/* NAVIGATION */}

      <nav className="flex gap-2 mb-4">
        {['feed', 'mine'].map((t) => (
          <button
            type="button"
            key={t}
            onClick={() => setTab(t)}
            className={`px-3 py-1 rounded ${tab === t
                ? 'bg-indigo-600 text-white'
                : 'bg-white border'
              }`}
          >
            {t === 'feed'
              ? 'Events'
              : `My Events (${mine.length})`}
          </button>
        ))}
      </nav>

      {/* ERROR */}

      {err && (
        <p className="text-red-600 mb-3">{err}</p>
      )}

      {/* EVENTS FEED */}

      {tab === 'feed' && (
        <>
          <div className="flex gap-2 mb-4">
            <input
              className="border rounded p-2 flex-1"
              placeholder="Search events"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />

            <select
              className="border rounded p-2"
              value={cat}
              onChange={(e) => setCat(e.target.value)}
            >
              {['All', ...INTERESTS].map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          {shown.length === 0 && !err && (
            <p className="text-slate-500">
              No events match your search.
            </p>
          )}

          <div className="grid sm:grid-cols-2 gap-3">
            {shown.map((event) => (
              <EventCard
                key={event.event_id}
                ev={event}
                onOpen={openEvent}
              />
            ))}
          </div>
        </>
      )}

      {/* MY EVENTS */}

      {tab === 'mine' && (
        <div className="grid sm:grid-cols-2 gap-3">
          {mine.length ? (
            mine.map((event) => (
              <EventCard
                key={event.event_id}
                ev={event}
                onOpen={setOpen}
              />
            ))
          ) : (
            <p className="text-slate-500">
              No registrations yet.
            </p>
          )}
        </div>
      )}

      {/* EVENT MODAL */}

      {open && (
        <Detail
          ev={open}
          msg={msg}
          busy={busy}
          onClose={() => setOpen(null)}
          onRegister={register}
        />
      )}

    </div>
  );
}
