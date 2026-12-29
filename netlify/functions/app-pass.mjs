// One-tap sign-in from Omnia into venue apps, for the owner and the developer only.
// Omnia never holds a venue's passwords or codes. It asks the venue for single-use passes that
// expire within minutes; the venue app trades a pass for its own normal sign-in.
// If anything here fails, the app simply opens on its usual sign-in screen.
import { VENUES, venueHeaders, json, caller } from "../lib/venues.mjs";

// which of the venue's two projects serves each app
const PROJECT_OF = { team: "team", wine: "cellar", retail: "cellar" };

export default async (req) => {
  try {
    if (req.method !== "POST") return json({ error: "POST only" }, 405);
    const body = await req.json().catch(() => ({}));
    const items = (Array.isArray(body.items) ? body.items : [{ venue: body.venue, app: body.app }])
      .filter((i) => i && typeof i.venue === "string" && typeof i.app === "string").slice(0, 24);

    // Who is calling, and which apps may they see? Both asked at once, both as the caller.
    const SUPA = process.env.OMNIA_SUPABASE_URL, ANON = process.env.OMNIA_ANON_KEY;
    const jwt = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
    const [me, ar] = await Promise.all([
      caller(req),
      jwt ? fetch(`${SUPA}/rest/v1/apps?select=venue_id,key,url,status`, { headers: { apikey: ANON, Authorization: `Bearer ${jwt}` } }).catch(() => null) : null,
    ]);
    if (!me) return json({ error: "not signed in" }, 401);
    if (me.role !== "owner" && me.role !== "developer") return json({ error: "forbidden" }, 403);
    const apps = ar && ar.ok ? await ar.json() : [];

    const one = async ({ venue, app }) => {
      const row = apps.find((a) => a.venue_id === venue && a.key === app && a.status === "live" && a.url);
      if (!row) return null;
      const url = row.url, v = VENUES[venue], side = PROJECT_OF[app];
      if (!v || !v.token) return { url, pass: false };
      let host = ""; try { host = new URL(url).host; } catch {}
      const own = v.pass && v.pass[host];   // this app hands out its own passes
      if (!own && (!side || !v[side])) return { url, pass: false };
      const passUrl = own || v[side].replace(/omnia-feed\/?$/, "omnia-pass");
      if (!own && passUrl === v[side]) return { url, pass: false };
      const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 7000);
      const r = await fetch(passUrl, {
        method: "POST", signal: ctl.signal, headers: own ? { "x-omnia-token": v.token, "content-type": "application/json" } : venueHeaders(v, side),
        body: JSON.stringify({ app, role: me.role, email: me.email }),
      }).catch(() => null);
      clearTimeout(timer);
      const out = r && r.ok ? await r.json().catch(() => null) : null;
      if (!out || !out.pass) return { url, pass: false };
      return { url: url.split("#")[0] + "#omnia=" + encodeURIComponent(out.pass), pass: true };
    };

    const results = await Promise.all(items.map(one));
    const passes = {};
    items.forEach((i, n) => { if (results[n]) passes[i.venue + "/" + i.app] = results[n]; });
    const first = items[0] ? passes[items[0].venue + "/" + items[0].app] : null;
    return json({ passes, url: first ? first.url : undefined, pass: first ? first.pass : undefined });
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
};
