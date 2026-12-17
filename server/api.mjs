import { ApiError, details, filters, find } from "./tmdb.mjs";
import { auth0Account, authConfig } from "./account.mjs";
import { mongoWatchlist } from "./mongo.mjs";

export const json = (value, status = 200, headers = {}) => Response.json(value, {
  status,
  headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...headers },
});

export function createApi({ env = {} } = {}) {
  const auth = authConfig(env);
  const account = auth0Account(auth);
  const storage = mongoWatchlist(
    env.MONGODB_URI, env.MONGODB_DB || "project3_movie",
    { username: env.MONGODB_USERNAME, password: env.MONGODB_PASSWORD },
  );
  const apiKey = env.TMDB_API_KEY?.trim();

  return async (request) => {
    const url = new URL(request.url);
    const { pathname } = url;
    const { method } = request;
    const context = { apiKey, signal: request.signal };
    const moviePath = /^\/api\/movie\/([1-9]\d*)$/.exec(pathname);
    const watchPath = /^\/api\/watchlist\/([1-9]\d*)$/.exec(pathname);
    const rawId = (moviePath || watchPath)?.[1];
    const id = Number(rawId);

    try {
      if (rawId && !Number.isSafeInteger(id)) throw new ApiError("Invalid movie ID.", 400);
      const origin = request.headers.get("origin");
      if (method !== "GET" && origin && origin !== url.origin)
        throw new ApiError("This request must come from the movie finder.", 403);

      if (pathname === "/api/config" && method === "GET")
        return json({
          mode: "live",
          catalog: apiKey ? "tmdb" : "unconfigured",
          auth,
        });

      if (pathname === "/api/find" && method === "GET")
        return json(await find(filters(url), context, Number(url.searchParams.get("page") ?? 1)));
      if (moviePath && method === "GET") return json({ movie: await details(id, context) });

      if (pathname === "/api/watchlist" || watchPath) {
        const userId = await account(request);
        if (pathname === "/api/watchlist" && method === "GET")
          return json({ items: await storage.list(userId) });
        if (watchPath && method === "PUT") {
          const movie = await details(id, context);
          const snapshot = {
            id, title: movie.title, year: movie.year, overview: movie.overview,
            posterPath: movie.posterPath, rating: movie.rating, genres: movie.genres,
          };
          return json({ item: await storage.add(userId, snapshot) });
        }
        if (watchPath && method === "DELETE") {
          await storage.remove(userId, id);
          return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
        }
        return json({ error: "Method not allowed." }, 405);
      }
      return json({ error: "Not found." }, 404);
    } catch (error) {
      if (error instanceof ApiError) return json({ error: error.message }, error.status);
      console.error("Movie API failed:", error.name);
      return json({ error: "The service is temporarily unavailable. Please try again." }, 503);
    }
  };
}
