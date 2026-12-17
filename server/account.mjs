import { createRemoteJWKSet, jwtVerify } from "jose";
import { ApiError } from "./tmdb.mjs";

export function authConfig(env) {
  const domain = env.AUTH0_DOMAIN?.trim();
  const clientId = env.AUTH0_CLIENT_ID?.trim();
  const audience = env.AUTH0_AUDIENCE?.trim();
  if (!domain || !/^(?:[a-z0-9-]+\.)+[a-z0-9-]+$/i.test(domain) || !clientId || !audience)
    return null;
  return { domain, clientId, audience };
}

export function auth0Account(config, keySet) {
  if (!config) return () => { throw new ApiError("Account access is not configured.", 503); };
  const issuer = "https://" + config.domain + "/";
  const jwks = keySet ?? createRemoteJWKSet(new URL(".well-known/jwks.json", issuer));
  return async (request) => {
    const token = request.headers.get("authorization")?.match(/^Bearer ([\w.-]+)$/i)?.[1];
    if (!token) throw new ApiError("Sign in to open your watchlist.", 401);
    try {
      const { payload } = await jwtVerify(token, jwks, {
        issuer,
        audience: config.audience,
        algorithms: ["RS256"],
        requiredClaims: ["sub", "exp"],
      });
      if (typeof payload.sub !== "string" || !payload.sub ||
          (payload.azp ?? payload.client_id) !== config.clientId ||
          payload.gty === "client-credentials" || payload.sub.endsWith("@clients")) {
        throw new Error("User token required");
      }
      return payload.sub;
    } catch {
      throw new ApiError("Your sign-in has expired. Please sign in again.", 401);
    }
  };
}
