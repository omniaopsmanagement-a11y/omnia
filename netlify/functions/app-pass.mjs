// One-tap sign-in from Omnia into a venue app, for the owner and the developer only.
// Omnia never holds a venue's passwords or codes. It asks the venue for a single-use pass that
// expires within a minute; the venue app trades that pass for its own normal sign-in.
// If anything here fails, the app simply opens on its usual sign-in screen.
import { VENUES, json, caller } from "../lib/venues.mjs";

// which of the venue's two projects serves each app
const PROJECT_OF = { team: "team", wine: "cellar", retail: "cellar" };

export default async (req) => {
  try {
    if (req.method !== "POST") return json({ error: "POST only" }, 405);
    const me = await caller(req);
    if (!me) return json({ error: "not signed in" }, 401);
    if (me.role !== "owner" && me.role !== "developer") return json({ error: "forbidden" }, 403);

    const { venue, app } = await req.json().catch(() => ({}));
    const v = VENUES[String(venue || "")];
    const side = PROJECT_OF[String(app || "")];

    // The app's address comes from Omnia's own list, read as the caller (so access rules apply).
    const SUPA = process.env.OMNIA_SUPABASE_URL, ANON = process.env.OMNIA_ANON_KEY;
    const ar = await fetch(`${SUPA}/rest/v1/apps?select=url,status&venue_id=eq.${encodeURIComponent(venue)}&key=eq.${encodeURIComponent(app)}`,
      { headers: { apikey: ANON, Authorization: `Bearer ${me.jwt}` } });
    const rows = ar.ok ? await ar.json() : [];
    const url = rows[0] && rows[0].status === "live" ? rows[0].url : null;
    if (!url) return json({ error: "app not available" }, 404);

    if (!v || !v.token || !side || !v[side]) return json({ url, pass: false });
    const passUrl = v[side].replace(/omnia-feed\/?$/, "omnia-pass");
    if (passUrl === v[side]) return json({ url, pass: false });

    const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 7000);
    const r = await fetch(passUrl, {
      method: "POST", signal: ctl.signal,
      headers: { "x-omnia-token": v.token, "content-type": "application/json" },
      body: JSON.stringify({ app, role: me.role, email: me.email }),
    }).catch(() => null);
    clearTimeout(timer);
    const out = r && r.ok ? await r.json().catch(() => null) : null;
    if (!out || !out.pass) return json({ url, pass: false });

    return json({ url: url.split("#")[0] + "#omnia=" + encodeURIComponent(out.pass), pass: true });
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
};
