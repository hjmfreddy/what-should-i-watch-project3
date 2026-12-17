const MOODS = {
  any: [],
  exciting: [28, 12, 53],
  funny: [35],
  relaxing: [35, 10751, 16],
  scary: [27, 53],
  emotional: [18, 10749],
  mysterious: [9648, 53],
};
const memo = new Map();
export class ApiError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.status = status;
  }
}
export function filters(url) {
  const q = (url.searchParams.get("q") || "").trim();
  const mood = url.searchParams.get("mood") || "any";
  if (q.length > 120 || !Object.hasOwn(MOODS, mood))
    throw new ApiError("Please enter a shorter title or select a valid mood.", 400);
  return { q, mood, moodGenres: MOODS[mood] };
}
async function tmdb(path, params, context = {}) {
  if (context.signal?.aborted) throw new DOMException("Cancelled", "AbortError");
  if (!context.apiKey) throw new ApiError("Movie search is not configured.", 503);
  const query = new URLSearchParams({ language: "en-US", ...params });
  const cacheKey = path + "?" + query;
  const cached = memo.get(cacheKey);
  if (cached && cached.until > Date.now()) return cached.data;
  const controller = new AbortController();
  const cancel = () => controller.abort();
  context.signal?.addEventListener("abort", cancel, {once:true});
  const timer = setTimeout(cancel, 8000);
  try {
    const url = new URL("https://api.themoviedb.org/3" + path);
    url.search = query;
    url.searchParams.set("api_key", context.apiKey);
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new ApiError(response.status === 401
      ? "TMDB rejected the server credentials."
      : response.status === 429 ? "Too many requests. Wait a moment and try again."
      : "TMDB could not complete this request. Please try again.", response.status === 429 ? 429 : response.status === 404 ? 404 : 502);
    const data = await response.json();
    if (memo.size >= 300) memo.delete(memo.keys().next().value);
    memo.set(cacheKey, {data, until:Date.now()+600000});
    return data;
  } catch (error) {
    if (context.signal?.aborted) throw new DOMException("Cancelled", "AbortError");
    if (error.name === "AbortError") throw new Error("TMDB took too long to respond. Please try again.");
    if (error instanceof ApiError) throw error;
    throw new Error("Cannot reach TMDB. Check your internet connection and try again.");
  } finally {
    clearTimeout(timer);
    context.signal?.removeEventListener("abort", cancel);
  }
}
const genreNames = {28:"Action",12:"Adventure",16:"Animation",35:"Comedy",80:"Crime",99:"Documentary",18:"Drama",10751:"Family",14:"Fantasy",36:"History",27:"Horror",10402:"Music",9648:"Mystery",10749:"Romance",878:"Science Fiction",10770:"TV Movie",53:"Thriller",10752:"War",37:"Western"};
export function publicMovie(m) {
  return {
    id: m.id,
    title: m.title,
    originalTitle: m.original_title,
    year: (m.release_date || "").slice(0, 4),
    releaseDate: m.release_date || null,
    runtime: m.runtime || null,
    rating: m.vote_count ? m.vote_average : null,
    votes: m.vote_count || 0,
    overview: m.overview || "",
    posterPath: m.poster_path || null,
    genres: (m.genres || (m.genre_ids || []).map(id => ({id, name: genreNames[id] || "Other"}))).map((g) => ({ id: g.id, name: g.name })),
    directors: (m.credits?.crew || []).filter((c) => c.job === "Director").map((c) => c.name),
    cast: (m.credits?.cast || []).slice(0, 6).map((c) => c.name),
    language: m.original_language || "",
    countries: (m.production_countries || []).map((c) => c.name),
    tagline: m.tagline || "",
  };
}
export async function details(id, env) {
  return publicMovie(await tmdb("/movie/" + id, { append_to_response: "credits" }, env));
}
function matchesGenres(ids, f) {
  return ids.includes(878) && (!f.moodGenres.length || f.moodGenres.some((id) => ids.includes(id)));
}
export function candidateMatches(m, f) {
  return (
    !m.adult &&
    matchesGenres(m.genre_ids || [], f) &&
    !!m.release_date &&
    m.release_date <= new Date().toISOString().slice(0, 10)
  );
}
export async function find(f, env, page = 1) {
  if (!Number.isInteger(page) || page < 1 || page > 500)
    throw new ApiError("Invalid result page.", 400);
  // Each branch requires science fiction AND one mood genre.
  const branches = f.q ? [null] : (f.moodGenres.length ? f.moodGenres : [null]);
  const pages = await Promise.all(branches.map(async (genre) => {
    const path = f.q ? "/search/movie" : "/discover/movie";
    const params = f.q
      ? { query: f.q, include_adult: "false" }
      : {
          with_genres: genre ? "878," + genre : "878",
          include_adult: "false", include_video: "false",
          sort_by: "popularity.desc",
          "primary_release_date.lte": new Date().toISOString().slice(0, 10),
        };
    const first = await tmdb(path, { ...params, page: "1" }, env);
    if (!Array.isArray(first.results)) throw new ApiError("Unexpected movie data.");
    if (page === 1) return first;
    if (page > first.total_pages) return { results: [], total_pages: first.total_pages };
    const data = await tmdb(path, { ...params, page: String(page) }, env);
    if (!Array.isArray(data.results)) throw new ApiError("Unexpected movie data.");
    return data;
  }));
  const candidates = [...new Map(pages.flatMap((p) => p.results)
    .filter((m) => candidateMatches(m, f)).map((m) => [m.id, m])).values()];
  // List endpoints already provide posters, genres, ratings and summaries.
  // Fetch credits and runtime only when a movie is opened.
  const results = candidates.map(publicMovie);
  const totalPages = Math.max(0, ...pages.map((p) => p.total_pages || 0));
  return {
    results,
    nextPage: page < Math.min(totalPages, 500) ? page + 1 : null,
    capped: totalPages > 500,
  };
}

