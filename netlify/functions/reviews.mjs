// GET /api/reviews
// Reads your Airbnb reviews from Hospitable and returns only the averages
// (overall rating, number of reviews, and category scores) for the website.
// Needs two Netlify environment variables:
//   HOSPITABLE_TOKEN        your Hospitable personal access token
//   HOSPITABLE_PROPERTY_ID  the property's ID in Hospitable
// Guest names, review text and private feedback are never sent to the page.

const env = (n) => (typeof Netlify !== "undefined" ? Netlify.env.get(n) : undefined) ?? process.env[n];
const CATEGORIES = ["checkin", "communication", "location", "accuracy", "cleanliness", "value"];
let cache = null; // { at, body }

export default async () => {
  const token = env("HOSPITABLE_TOKEN"), id = env("HOSPITABLE_PROPERTY_ID");
  if (!token || !id) return json({ error: "Reviews aren't connected yet." }, 503);
  if (cache && Date.now() - cache.at < 6 * 3600 * 1000) return json(cache.body);

  try {
    const reviews = [];
    for (let page = 1; page <= 20; page++) {
      const res = await fetch(`https://public.api.hospitable.com/v2/properties/${encodeURIComponent(id)}/reviews?per_page=100&page=${page}`, {
        headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      });
      if (!res.ok) throw new Error(`Hospitable returned HTTP ${res.status}`);
      const j = await res.json();
      reviews.push(...(j.data || []));
      if (!(j.meta && j.meta.last_page > page)) break;
    }
    const airbnb = reviews.filter((r) => r.platform === "airbnb" && r.public && Number(r.public.rating) > 0);
    const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
    const round = (x, d) => (x == null ? null : Math.round(x * 10 ** d) / 10 ** d);
    const categories = {};
    for (const c of CATEGORIES) {
      const vals = airbnb.flatMap((r) => (r.private?.detailed_ratings || []).filter((d) => d.type === c && d.rating > 0).map((d) => d.rating));
      categories[c] = round(avg(vals), 1);
    }
    const body = { count: airbnb.length, rating: round(avg(airbnb.map((r) => Number(r.public.rating))), 2), categories, updated: new Date().toISOString() };
    cache = { at: Date.now(), body };
    return json(body);
  } catch (e) {
    console.error(e);
    return json({ error: "Couldn't read reviews from Hospitable." }, 502);
  }
};

const json = (b, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json", "Cache-Control": s === 200 ? "public, max-age=3600" : "no-store" } });

export const config = { path: "/api/reviews" };
