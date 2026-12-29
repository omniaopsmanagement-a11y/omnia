// Omnia secure read-only proxy.
// Verifies the caller is an owner/developer in Omnia, then fetches the read-only summaries
// from each venue's projects using that venue's server-side token.
import { VENUES, venueHeaders, json, caller } from "../lib/venues.mjs";

export default async (req) => {
  try {
    const me = await caller(req);
    if (!me) return json({ error: "not signed in" }, 401);
    if (me.role !== "owner" && me.role !== "developer") return json({ error: "forbidden" }, 403);

    const call = (v, side) =>
      !v[side] ? Promise.resolve({ error: "not set up" }) :
      fetch(v[side], { method: "POST", headers: venueHeaders(v, side) })
        .then((x) => x.json())
        .catch((e) => ({ error: String(e) }));

    const venues = {};
    await Promise.all(Object.entries(VENUES).filter(([, v]) => v.token).map(async ([id, v]) => {
      const [cellar, team] = await Promise.all([call(v, "cellar"), call(v, "team")]);
      venues[id] = { cellar, team };
    }));

    // "cellar" and "team" at the top level are kept for older copies of the page still open in a browser.
    const first = venues.leclos || {};
    return json({ role: me.role, venues, cellar: first.cellar, team: first.team });
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
};
