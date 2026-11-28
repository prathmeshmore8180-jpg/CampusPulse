const BASE = import.meta.env.VITE_API_URL || 'http://localhost:8000';
async function call(path, opts = {}) {
  const r = await fetch(BASE + path, { headers: { 'Content-Type': 'application/json' }, ...opts });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(body.detail || 'Request failed'), { status: r.status });
  return body;
}
export const api = {
  createUser: (u) => call('/users', { method: 'POST', body: JSON.stringify(u) }),
  events: (uid, ranking) => call(`/events?user_id=${uid}&ranking=${ranking}`),
  register: (uid, eid) => call('/registrations', { method: 'POST', body: JSON.stringify({ user_id: uid, event_id: eid }) }),
  mine: (uid) => call(`/users/${uid}/registrations`),
};
