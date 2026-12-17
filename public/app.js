function safeReplaceState(...args) {
  if(location.protocol === "file:") return;
  try { history.replaceState(...args); } catch { /* URL persistence is optional. */ }
}
const $ = (selector) => document.querySelector(selector);
const moodLabels = {
  any: "Any mood",
  exciting: "Exciting",
  funny: "Funny",
  relaxing: "Relaxing",
  scary: "Scary",
  emotional: "Emotional",
  mysterious: "Mysterious",
};
let generation = 0, detailGeneration = 0;
let nextPage = null, activeFilters = null, loading = false;
const shownIds = new Set();
const requests = new Map();
const node = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};
function poster(movie) {
  const box = node("div", "poster", "No poster available");
  if (typeof movie.posterPath !== "string" || !/^\/[a-zA-Z0-9._-]+$/.test(movie.posterPath))
    return box;
  const img = node("img");
  img.alt = movie.title + " poster";
  img.loading = "lazy";
  img.decoding = "async";
  img.width = 342;
  img.height = 513;
  img.onerror = () => box.replaceChildren(document.createTextNode("No poster available"));
  img.src = "https://image.tmdb.org/t/p/w342" + movie.posterPath;
  box.replaceChildren(img);
  return box;
}
function truncate(text, max = 230) {
  return text.length > max ? text.slice(0, max).replace(/\s+\S*$/, "") + "…" : text;
}
function meta(m) {
  return [
    m.year || "Year unavailable",
    m.runtime ? m.runtime + " min" : "Runtime unavailable",
    m.rating !== null ? Number(m.rating).toFixed(1) + " / 10" : "Not rated",
  ].join(" · ");
}
function clearError() {
  $("#form-error").hidden = true;
  $("#query").removeAttribute("aria-invalid");
}
function error(message) {
  $("#form-error").textContent = message;
  $("#form-error").hidden = false;
  $("#query").setAttribute("aria-invalid", "true");
  $("#query").focus();
}
function readFilters() {
  return { q: $("#query").value.trim(), mood: $("#mood").value };
}
function parseInput() {
  const f = readFilters();
  if (f.q.length > 120) throw Error("Please use a title of 120 characters or fewer.");
  if (!Object.hasOwn(moodLabels, f.mood)) throw Error("Please select a valid mood.");
  return f;
}
function saveUrl(f) {
  const p = new URLSearchParams();
  Object.entries(f).forEach(([k, v]) => {
    if (v && v !== "any") p.set(k, v);
  });
  safeReplaceState(null, "", location.pathname + (p.size ? "?" + p : ""));
}
async function api(path, params = {}, channel = "find") {
  requests.get(channel)?.abort();
  const c = new AbortController();
  requests.set(channel, c);
  const timer = setTimeout(() => c.abort(), 60000);
  try {
    const query = new URLSearchParams(params);
    return await fetchJson("/api/" + path + (query.size ? "?" + query : ""), { signal: c.signal });
  } catch (e) {
    if (e.name === "AbortError" && requests.get(channel) !== c) throw e;
    throw Error(e.name === "AbortError" ? "The request timed out. Please try again." : e.message);
  } finally {
    clearTimeout(timer);
  }
}
function empty(container, title, message, retry) {
  const panel = node("div", "empty");
  panel.append(node("h3", "", title), node("p", "", message));
  if (retry) {
    const b = node("button", "secondary", "Try again");
    b.type = "button";
    b.onclick = retry;
    panel.append(b);
  }
  container.replaceChildren(panel);
}
function movieButton(movie) {
  const b = node("button", "secondary", "Movie Details");
  b.type = "button";
  b.setAttribute("aria-label", "View details for " + movie.title);
  b.onclick = () => openDetails(movie.id);
  return b;
}
const cardReveal = typeof IntersectionObserver === "function" ? new IntersectionObserver(entries => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      entry.target.animate([
        { opacity: 0.25, translate: "0 24px" },
        { opacity: 1, translate: "0 0" }
      ], { duration: 550, easing: "cubic-bezier(.2,.7,.2,1)" });
    }
    cardReveal.unobserve(entry.target);
  }
}, { threshold: 0.08 }) : null;
function card(movie, inWatchlist = false) {
  const box = node("article", "movie-card");
  const artwork = node("div", "card-artwork");
  artwork.append(poster(movie));
  if (movie.rating !== null) artwork.append(node("span", "rating-badge", "★ " + Number(movie.rating).toFixed(1)));
  const info = node("div", "card-body");
  info.append(node("p", "card-kicker", movie.genres.slice(0, 2).map(g => g.name).join(" / ")),
    node("h3", "", movie.title),
    node("p", "meta", movie.year || "Year unavailable"),
    node("p", "overview", truncate(movie.overview || "No synopsis is available.", 160)));
  const actions = node("div", "card-actions");
  actions.append(movieButton(movie), watchButton(movie, inWatchlist));
  info.append(actions);
  box.append(artwork, info);
  cardReveal?.observe(box);
  return box;
}

function dirty() {
  // Draft inputs do not change the applied search or its pagination.
  const draft = readFilters();
  $("#pending-filters").hidden = !activeFilters ||
    (draft.q === activeFilters.q && draft.mood === activeFilters.mood);
  clearError();
}

async function find(f, id, page = 1) {
  loading = true;
  $("#load-more").disabled = true;
  $("#results").setAttribute("aria-busy", "true");
  $("#results-status").textContent = "Loading matching sci-fi movies…";
  try {
    const data = await api("find", { ...f, page }, "find");
    if (id !== generation) return;
    const fragment = document.createDocumentFragment();
    for (const movie of data.results) {
      if (shownIds.has(movie.id)) continue;
      shownIds.add(movie.id);
      fragment.append(card(movie));
    }
    $("#results").append(fragment);
    nextPage = data.nextPage;
    $("#load-more").hidden = !nextPage;
    $("#load-more").textContent = "Load more";
    $("#result-count").textContent = shownIds.size + (shownIds.size === 1 ? " movie loaded" : " movies loaded");
    $("#results-status").textContent = nextPage
      ? (data.results.length ? "More results are available. Select Load more."
          : "No new matches on this page. Select Load more to continue.")
      : data.capped
        ? "Reached TMDB’s 500-page limit. Refine your title or mood to explore more."
        : shownIds.size ? "All matching results have been loaded." : "No matching sci-fi movies. Try another title or mood.";
    return data;
  } catch (e) {
    if (id !== generation) return;
    nextPage = page;
    $("#load-more").hidden = false;
    $("#load-more").textContent = "Try again";
    $("#results-status").textContent = e.message + (shownIds.size ? " Your loaded movies have been kept." : "");
    return { error: e.message };
  } finally {
    if (id === generation) {
      loading = false;
      $("#load-more").disabled = false;
      $("#results").setAttribute("aria-busy", "false");
    }
  }
}
async function submit(scrollToResults = false) {
  let f;
  try {
    f = parseInput();
    clearError();
  } catch (e) {
    error(e.message);
    return { error: e.message };
  }
  const id = ++generation;
  activeFilters = f;
  dirty();
  nextPage = null;
  shownIds.clear();
  cardReveal?.disconnect();
  $("#results").replaceChildren();
  $("#result-count").textContent = "";
  $("#load-more").hidden = true;
  saveUrl(f);
  $("#matches-section").hidden = false;
  if (scrollToResults) {
    $("#matches-heading").focus({ preventScroll: true });
    $("#matches-section").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "start" });
  }
  return find(f, id);
}
$("#load-more").onclick = () => {
  if (!loading && nextPage && activeFilters) find(activeFilters, generation, nextPage);
};
async function openDetails(id) {
  const version = ++detailGeneration;
  $("#detail-content").replaceChildren(node("p", "loading", "Loading movie details…"));
  if (!$("#detail").open) $("#detail").showModal();
  try {
    const { movie: m } = await api("movie/" + id, {}, "detail");
    if (version !== detailGeneration || !$("#detail").open) return;
    const layout = node("div", "detail-layout"),
      info = node("div"),
      title = node("h2", "", m.title);
    title.id = "detail-title";
    info.append(node("p", "eyebrow", "THE STORY BEYOND THE STARS"), title);
    if (m.tagline) info.append(node("p", "tagline", m.tagline));
    if (m.originalTitle !== m.title) info.append(node("p", "help", m.originalTitle));
    const dl = node("dl");
    const fields = [
      ["Year", m.year || "Not available"],
      ["Release date", m.releaseDate || "Not available"],
      ["Director", m.directors.join(", ") || "Not available"],
      ["Runtime", m.runtime ? m.runtime + " minutes" : "Not available"],
      [
        "Rating",
        m.rating !== null
          ? Number(m.rating).toFixed(1) + " / 10 (" + m.votes.toLocaleString() + " votes)"
          : "Not rated",
      ],
      ["Genres", m.genres.map((g) => g.name).join(", ")],
      ["Cast", m.cast.join(", ") || "Not available"],
      ["Countries", m.countries.join(", ") || "Not available"],
    ];
    for (const [label, value] of fields) dl.append(node("dt", "", label), node("dd", "", value));
    info.append(
      dl,
      node("h3", "", "Synopsis"),
      node("p", "overview", m.overview || "No synopsis is available."),
    );
    const a = node("a", "", "View on TMDB");
    a.href = "https://www.themoviedb.org/movie/" + m.id;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    const actions = node("div", "detail-actions");
    actions.append(watchButton(m), a);
    info.append(actions);
    layout.append(poster(m), info);
    $("#detail-content").replaceChildren(layout);
  } catch (e) {
    if (version !== detailGeneration) return;
    empty($("#detail-content"), "Details unavailable", e.message, () => openDetails(id));
  }
}
$("#close-detail").onclick = () => $("#detail").close();
$("#detail").addEventListener("close", () => {
  detailGeneration++;
  requests.get("detail")?.abort();
});
$("#query").oninput = dirty;
$("#mood").addEventListener("change", dirty);
$("#finder-form").onsubmit = (e) => {
  e.preventDefault();
  submit(true);
};
const urlParams = new URLSearchParams(location.search);
$("#query").value = (urlParams.get("q") || "").slice(0, 120);
if (Object.hasOwn(moodLabels, urlParams.get("mood")))
  $("#mood").value = urlParams.get("mood");
if (urlParams.has("q") || urlParams.has("mood")) submit();
