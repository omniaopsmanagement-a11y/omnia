// One entry per venue. Each venue has its own token and its own addresses, set as environment
// variables on this Netlify project. A venue with no token set is skipped. Tokens never reach the browser.
// "region" is where the venue's database lives: asking its functions to run there makes them several times faster.
export const VENUES = {
  leclos:  { token: process.env.OMNIA_FEED_TOKEN,
             cellar: process.env.CELLAR_FEED_URL, cellarRegion: "ap-southeast-1",
             team: process.env.TEAM_FEED_URL,     teamRegion: "ap-southeast-2",
             // apps that are not served by one of the two projects hand out their own passes (matched by web address)
             pass: { "leclos-studio.netlify.app": "https://leclos-studio.netlify.app/api/omnia-pass" } },
  matisse: { token: process.env.MATISSE_FEED_TOKEN,
             cellar: process.env.MATISSE_CELLAR_FEED_URL, cellarRegion: "ap-southeast-1",
             team: process.env.MATISSE_TEAM_FEED_URL,     teamRegion: "ap-southeast-1" },
};

export function venueHeaders(v, side) {
  const h = { "x-omnia-token": v.token, "content-type": "application/json" };
  if (v[side + "Region"]) h["x-region"] = v[side + "Region"];
  return h;
}

export function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
}

// Who is calling? Returns { uid, email, role, jwt } for a signed-in Omnia user, or null.
// The user id is read from the sign-in token, then confirmed by asking Omnia's database for that
// user's own profile WITH the token: the database rejects a forged or expired token.
export async function caller(req) {
  const jwt = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!jwt) return null;
  let claims;
  try { claims = JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString("utf8")); } catch { return null; }
  if (!claims || !claims.sub || !/^[0-9a-f-]{36}$/i.test(claims.sub)) return null;
  const SUPA = process.env.OMNIA_SUPABASE_URL, ANON = process.env.OMNIA_ANON_KEY;
  const pr = await fetch(`${SUPA}/rest/v1/profiles?select=id,role&id=eq.${claims.sub}`, { headers: { apikey: ANON, Authorization: `Bearer ${jwt}` } });
  if (!pr.ok) return null;
  const rows = await pr.json();
  if (!Array.isArray(rows) || !rows[0] || rows[0].id !== claims.sub) return null;
  return { uid: claims.sub, email: String(claims.email || "").toLowerCase(), role: rows[0].role, jwt };
}
