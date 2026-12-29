// One entry per venue. Each venue has its own token and its own addresses, set as environment
// variables on this Netlify project. A venue with no token set is skipped. Tokens never reach the browser.
export const VENUES = {
  leclos:  { token: process.env.OMNIA_FEED_TOKEN,   cellar: process.env.CELLAR_FEED_URL,         team: process.env.TEAM_FEED_URL },
  matisse: { token: process.env.MATISSE_FEED_TOKEN, cellar: process.env.MATISSE_CELLAR_FEED_URL, team: process.env.MATISSE_TEAM_FEED_URL },
};

export function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
}

// Who is calling? Returns { uid, email, role, jwt } for a signed-in Omnia user, or null.
export async function caller(req) {
  const jwt = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!jwt) return null;
  const SUPA = process.env.OMNIA_SUPABASE_URL, ANON = process.env.OMNIA_ANON_KEY;
  const ur = await fetch(`${SUPA}/auth/v1/user`, { headers: { apikey: ANON, Authorization: `Bearer ${jwt}` } });
  if (!ur.ok) return null;
  const user = await ur.json();
  if (!user || !user.id) return null;
  const pr = await fetch(`${SUPA}/rest/v1/profiles?select=role&id=eq.${user.id}`, { headers: { apikey: ANON, Authorization: `Bearer ${jwt}` } });
  if (!pr.ok) return null;
  const rows = await pr.json();
  return { uid: user.id, email: String(user.email || "").toLowerCase(), role: Array.isArray(rows) && rows[0] ? rows[0].role : null, jwt };
}
