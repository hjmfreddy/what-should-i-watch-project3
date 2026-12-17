import { cp, mkdir, rm } from "node:fs/promises";

await rm(new URL("../dist/", import.meta.url), { recursive: true, force: true });
await cp(new URL("../public/", import.meta.url), new URL("../dist/", import.meta.url), { recursive: true });
await mkdir(new URL("../dist/vendor/", import.meta.url));
for (const file of ["auth0-spa-js.production.js", "auth0-spa-js.production.js.map"]) {
  await cp(new URL("../node_modules/@auth0/auth0-spa-js/dist/" + file, import.meta.url),
    new URL("../dist/vendor/" + file, import.meta.url));
}
