import { createApi } from "../../server/api.mjs";

const keys = ["AUTH0_DOMAIN", "AUTH0_CLIENT_ID", "AUTH0_AUDIENCE", "MONGODB_URI", "MONGODB_USERNAME", "MONGODB_PASSWORD", "MONGODB_DB", "TMDB_API_KEY"];
const api = createApi({ env: Object.fromEntries(keys.map((key) => [key, Netlify.env.get(key)])) });

export default api;
export const config = { path: "/api/*" };
