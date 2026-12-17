const watch = {
  config: null,
  client: null,
  user: null,
  phase: "loading",
  loaded: false,
  loadingList: false,
  listError: "",
  movies: new Map(),
  busy: new Set(),
};

function announce(message) {
  const status = $("#account-status");
  status.textContent = message;
  status.hidden = !message;
}

function showWatchlist(show = true) {
  const section = $("#watchlist");
  section.hidden = !show;
  $("#browse-view").hidden = show;
  $("#watchlist-nav").setAttribute("aria-expanded", String(show));
  if (show) {
    renderWatchlist();
    $("#watchlist-heading").focus();
    section.scrollIntoView({ block: "start" });
  } else {
    $("#watchlist-nav").focus();
    $("#watchlist-nav").scrollIntoView({ block: "nearest" });
  }
}

function reflectAccount() {
  $("#sign-in").hidden = Boolean(watch.user);
  $("#sign-in").disabled = watch.phase === "loading";
  $("#sign-out").hidden = !watch.user;
  updateWatchButtons();
  renderWatchlist();
}

function updateWatchButton(button) {
  const id = Number(button.dataset.movieId);
  const saved = watch.movies.has(id);
  const inList = button.dataset.inWatchlist === "true";
  button.textContent = inList ? "Remove" : saved ? "Saved" : "Save";
  button.setAttribute("aria-label", (saved ? "Remove " : "Save ") + button.dataset.title +
    (saved ? " from My Watchlist" : " to My Watchlist"));
  if (!inList) button.setAttribute("aria-pressed", String(saved));
  button.disabled = watch.phase === "loading" || watch.busy.has(id) || watch.loadingList;
}

function updateWatchButtons() {
  document.querySelectorAll(".watch-toggle").forEach(updateWatchButton);
  $("#watchlist-nav").textContent = "My Watchlist" +
    (watch.user && watch.loaded ? " (" + watch.movies.size + ")" : "");
}

function watchButton(movie, inWatchlist = false) {
  const button = node("button", "secondary watch-toggle");
  button.type = "button";
  button.dataset.movieId = movie.id;
  button.dataset.inWatchlist = inWatchlist;
  button.dataset.title = movie.title;
  updateWatchButton(button);
  button.onclick = () => toggleMovie(movie.id, inWatchlist);
  return button;
}

function renderWatchlist() {
  if ($("#watchlist").hidden) return;
  const grid = $("#saved-movies");
  const status = $("#watchlist-status");
  status.textContent = "";
  if (watch.loadingList || watch.phase === "loading") {
    grid.replaceChildren();
    status.textContent = "Loading your watchlist…";
  } else if (!watch.user) {
    empty(grid, "Your own sci-fi watchlist", "Sign in to save films and come back to them later.");
    const button = node("button", "secondary", "Sign In");
    button.type = "button";
    button.onclick = () => signIn();
    grid.querySelector(".empty").append(button);
  } else if (watch.listError) {
    empty(grid, "Watchlist unavailable", watch.listError, loadWatchlist);
  } else if (!watch.movies.size) {
    empty(grid, "Your watchlist is empty", "Browse films and select Save to add one.");
  } else {
    status.textContent = watch.movies.size + (watch.movies.size === 1 ? " movie saved" : " movies saved");
    const active = grid.contains(document.activeElement);
    grid.replaceChildren(...Array.from(watch.movies.values(), ({ movie }) => card(movie, true)));
    if (active) $("#watchlist-heading").focus({ preventScroll: true });
  }
}

class ProjectServerError extends Error {
  constructor() {
    super("The Project 3 server is required. In the project terminal, run npm start and open http://localhost:5178/.");
  }
}

async function fetchJson(path, options = {}) {
  if (location.protocol === "file:") throw new ProjectServerError();
  const response = await fetch(path, options);
  if (response.status === 204) return null;
  if (!response.headers.get("content-type")?.includes("application/json")) {
    if (["localhost", "127.0.0.1"].includes(location.hostname)) throw new ProjectServerError();
    throw Error("The server returned an unexpected response. Please try again.");
  }
  const result = await response.json();
  if (!response.ok) throw Error(result.error || "The request failed. Please try again.");
  return result;
}

async function watchRequest(suffix = "", method = "GET") {
  const token = await watch.client.getTokenSilently();
  return fetchJson("/api/watchlist" + suffix, {
    method,
    headers: { Authorization: "Bearer " + token },
  });
}

async function loadWatchlist() {
  if (!watch.user || watch.loadingList) return false;
  const currentUser = watch.user;
  watch.loadingList = true;
  watch.listError = "";
  reflectAccount();
  try {
    const { items } = await watchRequest();
    if (watch.user !== currentUser) return false;
    watch.movies = new Map(items.map((item) => [item.movieId, item]));
    watch.loaded = true;
    return true;
  } catch (failure) {
    if (watch.user === currentUser) {
      watch.loaded = false;
      watch.listError = failure.error === "login_required"
        ? "Sign out and sign in again to renew your session." : failure.message;
      announce(watch.listError);
    }
    return false;
  } finally {
    if (watch.user === currentUser) {
      watch.loadingList = false;
      reflectAccount();
    }
  }
}

async function toggleMovie(id, remove = false, forceSave = false) {
  if (watch.phase === "loading" || watch.busy.has(id) || watch.loadingList) return;
  if (!watch.user) return signIn(id);
  if (!watch.loaded && !await loadWatchlist()) return;
  if (watch.busy.has(id)) return;
  const shouldRemove = !forceSave && (remove || watch.movies.has(id));
  watch.busy.add(id);
  $("#sign-out").disabled = true;
  updateWatchButtons();
  try {
    const result = await watchRequest("/" + id, shouldRemove ? "DELETE" : "PUT");
    if (shouldRemove) watch.movies.delete(id);
    else watch.movies.set(id, result.item);
    announce(shouldRemove ? "Removed from My Watchlist." : "Saved to My Watchlist.");
    renderWatchlist();
  } catch (failure) {
    announce(failure.error === "login_required"
      ? "Sign out and sign in again to renew your session." : failure.message);
  } finally {
    watch.busy.delete(id);
    $("#sign-out").disabled = watch.busy.size > 0;
    updateWatchButtons();
  }
}

async function signIn(id = null) {
  if (watch.phase === "loading") return;
  if (!watch.client) {
    announce("Sign-in is unavailable. Please try again later.");
    return;
  }
  try {
    $("#sign-in").disabled = true;
    await watch.client.loginWithRedirect({
      appState: { movieId: id, returnTo: location.pathname + location.search, openWatchlist: !$("#watchlist").hidden },
    });
  } catch {
    announce("Unable to open sign-in. Please try again.");
  } finally {
    $("#sign-in").disabled = false;
  }
}

async function signOut() {
  if (watch.busy.size) return;
  try {
    await watch.client.logout({ logoutParams: { returnTo: location.origin } });
  } catch {
    announce("Unable to sign out. Please try again.");
  }
}

async function initializeAccount() {
  let afterLogin;
  const hasCallback = new URLSearchParams(location.search).has("state") &&
    /[?&](code|error)=/.test(location.search);
  try {
    watch.config = await fetchJson("/api/config");
    if (watch.config.auth && window.auth0) {
      const { domain, clientId, audience } = watch.config.auth;
      watch.client = new window.auth0.Auth0Client({
        domain, clientId,
        authorizationParams: { audience, redirect_uri: location.origin },
      });
      if (hasCallback) {
        afterLogin = (await watch.client.handleRedirectCallback()).appState;
        const next = new URL(afterLogin?.returnTo || "/", location.origin);
        safeReplaceState(null, "", next.origin === location.origin ? next.pathname + next.search : "/");
        const search = new URLSearchParams(location.search);
        $("#query").value = (search.get("q") || "").slice(0, 120);
        $("#mood").value = Object.hasOwn(moodLabels, search.get("mood")) ? search.get("mood") : "any";
        if (search.has("q") || search.has("mood")) submit();
      } else {
        await watch.client.checkSession();
      }
      if (await watch.client.isAuthenticated()) {
        const profile = await watch.client.getUser();
        watch.user = profile?.sub ? profile.name || "your account" : null;
      }
    }
    if (watch.user) announce("Signed in as " + watch.user + ".");
  } catch (failure) {
    if (hasCallback) safeReplaceState(null, "", "/");
    announce(failure instanceof ProjectServerError
      ? failure.message : "Unable to complete sign-in. Please try again.");
  } finally {
    watch.phase = "ready";
    reflectAccount();
  }
  if (watch.user) {
    const loaded = await loadWatchlist();
    if (loaded && Number.isSafeInteger(afterLogin?.movieId) && afterLogin.movieId > 0) {
      await toggleMovie(afterLogin.movieId, false, true);
      showWatchlist();
    } else if (afterLogin?.openWatchlist || location.hash === "#watchlist") {
      showWatchlist();
    }
  }
}

document.addEventListener("DOMContentLoaded", () => {
  $("#sign-in").onclick = () => signIn();
  $("#sign-out").onclick = signOut;
  $("#watchlist-nav").onclick = () => showWatchlist($("#watchlist").hidden);
  $("#watchlist-close").onclick = () => showWatchlist(false);
  initializeAccount();
});
