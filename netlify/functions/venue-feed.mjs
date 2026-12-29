// Omnia secure read-only proxy.
// Verifies the caller is an owner/developer in Omnia, then fetches the
// read-only summaries from each venue's projects using that venue's server-side token.
// The tokens never reach the browser.

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json" },
  });
}

export default async (req) => {
  try {
    const auth = req.headers.get("authorization") || "";
    const jwt = auth.replace(/^Bearer\s+/i, "").trim();
    if (!jwt) return json({ error: "not signed in" }, 401);

    const SUPA = process.env.OMNIA_SUPABASE_URL;
    const ANON = process.env.OMNIA_ANON_KEY;

    // Who is calling? Resolve the user id, then read exactly their own profile row.
    const ur = await fetch(`${SUPA}/auth/v1/user`, {
      headers: { apikey: ANON, Authorization: `Bearer ${jwt}` },
    });
    if (!ur.ok) return json({ error: "auth check failed" }, 401);
    const user = await ur.json();
    const uid = user && user.id;
    if (!uid) return json({ error: "auth check failed" }, 401);
    const pr = await fetch(`${SUPA}/rest/v1/profiles?select=role&id=eq.${uid}`, {
      headers: { apikey: ANON, Authorization: `Bearer ${jwt}` },
    });
    if (!pr.ok) return json({ error: "auth check failed" }, 401);
    const rows = await pr.json();
    const role = Array.isArray(rows) && rows[0] ? rows[0].role : null;
    if (role !== "owner" && role !== "developer") {
      return json({ error: "forbidden" }, 403);
    }

    // One entry per venue. Each venue has its own token and its own two feed addresses,
    // set as environment variables on this Netlify project. A venue with no token set is skipped.
    const VENUES = {
      leclos:  { token: process.env.OMNIA_FEED_TOKEN,   cellar: process.env.CELLAR_FEED_URL,         team: process.env.TEAM_FEED_URL },
      matisse: { token: process.env.MATISSE_FEED_TOKEN, cellar: process.env.MATISSE_CELLAR_FEED_URL, team: process.env.MATISSE_TEAM_FEED_URL },
    };
    const call = (url, token) =>
      !url ? Promise.resolve({ error: "not set up" }) :
      fetch(url, {
        method: "POST",
        headers: { "x-omnia-token": token, "content-type": "application/json" },
      })
        .then((x) => x.json())
        .catch((e) => ({ error: String(e) }));

    const venues = {};
    await Promise.all(Object.entries(VENUES).filter(([, v]) => v.token).map(async ([id, v]) => {
      const [cellar, team] = await Promise.all([call(v.cellar, v.token), call(v.team, v.token)]);
      venues[id] = { cellar, team };
    }));

    // "cellar" and "team" at the top level are kept for older copies of the page still open in a browser.
    const first = venues.leclos || {};
    return json({ role, venues, cellar: first.cellar, team: first.team });
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
};
