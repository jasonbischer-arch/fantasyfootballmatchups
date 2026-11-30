/* The Sports Mattress — single-page site. Data comes from data.json, written by build.py. */
(() => {
"use strict";

const POS = ["QB", "RB", "WR", "TE"];
const POS_NAME = { QB: "quarterbacks", RB: "running backs", WR: "wide receivers", TE: "tight ends" };
const RECENT = 3;
const PLAYOFF_WEEKS = new Set([15, 16, 17]);
const PAGES = ["home", "matchups", "start-sit", "my-team", "trade", "players", "schedule", "teams", "about", "how-it-works", "privacy", "terms", "login", "signup", "forgot", "reset", "account", "forum", "write", "moderate", "sports-betting", "pro", "unsubscribe", "notfound"];
const PAGE_TITLES = {
  unsubscribe: "Unsubscribe",
  home: "Fantasy Football Matchups, Start/Sit and Trade Analyzer", "start-sit": "Start / Sit", "my-team": "My Team",
  trade: "Trade Analyzer", players: "Player Usage", schedule: "Strength of Schedule", teams: "Team Tendencies",
  about: "About", "how-it-works": "How It Works", privacy: "Privacy", terms: "Terms of Use",
  "sports-betting": "Sports Betting", pro: "Sports Mattress Pro", forum: "Forum", write: "Your threads", moderate: "Review submissions", notfound: "Page not found", post: "Thread",
  login: "Log in", signup: "Create account", forgot: "Reset password", reset: "Set new password", account: "Your account",
};

let D = null;                         // data.json
// On the live site pages have real URLs (/trade/, /players/ ...); the preview uses #trade style.
const CLEAN = !!window.TSM_CLEAN;
const BASE = window.TSM_BASE || "";
const routePath = r => (r === "home" ? "/" : `/${r}/`);
const STATIC_ROUTE = /^(player\/[a-z0-9-]+|team\/[a-z]{2,3})$/;   // pre-built pages (full page loads)
function isRoute(r) { return PAGES.includes(r) || POS.includes(String(r).toUpperCase()) || /^(forum|blog)\/[a-z0-9-]+$/.test(r) || STATIC_ROUTE.test(r); }
function currentRoute() {
  if (CLEAN) return location.pathname.replace(/^\/+|\/+$/g, "").toLowerCase() || "home";
  return location.hash.slice(1).toLowerCase();
}
function navigate(r) {
  if (CLEAN) { if (location.pathname !== routePath(r)) history.pushState(null, "", routePath(r)); route(true); }
  else navigate(r);
}
// Turn #route links into real paths so search engines can follow them.
function cleanLinks(root = document) {
  if (!CLEAN) return;
  root.querySelectorAll('a[href^="#"]').forEach(a => {
    const r = a.getAttribute("href").slice(1).toLowerCase();
    if (r && isRoute(r)) a.setAttribute("href", routePath(r));
  });
}
const byId = new Map();
const byLabel = new Map();
const state = {
  fmt: "ppr", page: "home", pos: "QB", sort: null, q: "",
  pl: { pos: "ALL", team: "", q: "", sort: { key: "ppg", dir: -1 }, limit: 50 },
  sos: { pos: "RB", sort: { key: "next4", dir: -1 } },
  tm: { sort: { key: "implied", dir: -1 } },
};
const ss = { a: null, b: null, example: false };

// ------------------------------------------------------------------ storage (per-viewer conveniences)
const store = {
  get(k, dflt) { try { const v = localStorage.getItem(k); return v == null ? dflt : JSON.parse(v); } catch (e) { return dflt; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } },
};

// ------------------------------------------------------------------ helpers
const $ = sel => document.querySelector(sel);
function esc(s) { return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
const f1 = v => v == null || Number.isNaN(v) ? "—" : Number(v).toFixed(1);
const f2 = v => v == null || Number.isNaN(v) ? "—" : Number(v).toFixed(2);
const pct = v => v == null || Number.isNaN(v) ? "—" : Math.round(v * 100) + "%";
function ordinal(n) { const s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
function pts(o, f) { return f === "half" ? (o.ppr + o.std) / 2 : o[f]; }
function fmtLabel() { return D.formats[state.fmt]; }
function kickLabel(k, withTime) {
  if (!k) return "";
  const [day, time] = k.split(" ");
  const d = new Date(day + "T12:00:00");
  if (isNaN(d)) return "";
  const wd = d.toLocaleDateString("en-US", { weekday: "short" });
  if (!withTime || !time) return wd;
  let [h, m] = time.split(":").map(Number);
  const ap = h >= 12 ? "PM" : "AM"; h = h % 12 || 12;
  return `${wd} ${h}:${String(m).padStart(2, "0")} ${ap} ET`;
}
function initials(name) { return name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join(""); }
function lastName(name) { const p = name.split(" "); return p.length > 1 ? p.slice(1).join(" ") : name; }

// Three-stop color scale (the matchup chart scale).
const RED = [230, 124, 115], ORANGE = [246, 178, 107], YELLOW = [255, 217, 102], GREEN = [87, 187, 138];
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
function scaleColor(v, min, mid, max, midColor = ORANGE) {
  let c;
  if (v == null || max === min) c = midColor;
  else if (v <= mid) c = mix(RED, midColor, mid === min ? 1 : Math.max(0, (v - min) / (mid - min)));
  else c = mix(midColor, GREEN, max === mid ? 1 : Math.min(1, (v - mid) / (max - mid)));
  return `rgb(${c.join(",")})`;
}
function median(arr) { const s = [...arr].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
function stops(vals) { vals = vals.filter(v => v != null && !Number.isNaN(v)); return vals.length ? [Math.min(...vals), median(vals), Math.max(...vals)] : [0, 0, 0]; }
const rankColor = r => scaleColor(r, 1, 16.5, 32, ORANGE);
const rankChip = (r, title) => r == null ? `<span class="badge">BYE</span>` : `<span class="rchip" style="background:${rankColor(r)}"${title ? ` title="${esc(title)}"` : ""}>${r}</span>`;

function avatar(p) {
  return `<span class="avatar" aria-hidden="true">${esc(initials(p.name))}${p.img ? `<img src="${esc(p.img)}" alt="" loading="lazy" decoding="async" width="34" height="34" referrerpolicy="no-referrer">` : ""}</span>`;
}
const playerUrl = p => (CLEAN && p.slug ? `/player/${p.slug}/` : null);
const plink = (p, text) => playerUrl(p)
  ? `<a class="plink" href="${playerUrl(p)}" data-pid="${esc(p.id)}">${esc(text ?? p.name)}</a>`
  : `<button type="button" class="plink" data-pid="${esc(p.id)}">${esc(text ?? p.name)}</button>`;
const teamUrl = abbr => (CLEAN ? `/team/${String(abbr).toLowerCase()}/` : null);
function sortBtn(key, label, cur) {
  const dir = cur && cur.key === key ? (cur.dir > 0 ? "▲" : "▼") : null;
  return `<button type="button" class="sort" data-sort="${key}"${dir ? ` data-dir="${dir}"` : ""}>${label}</button>`;
}
function nextSort(cur, key, textKeys = []) {
  if (cur && cur.key === key) return { key, dir: -cur.dir };
  return { key, dir: textKeys.includes(key) ? 1 : -1 };
}
function cmp(a, b, dir) {
  const na = a == null || Number.isNaN(a), nb = b == null || Number.isNaN(b);
  if (na && nb) return 0; if (na) return 1; if (nb) return -1;
  return (typeof a === "string" ? a.localeCompare(b) : a - b) * dir;
}

// ------------------------------------------------------------------ weather
const SUN = `<circle cx="12" cy="12" r="4.2" fill="#f6b26b"/><g stroke="#f6b26b" stroke-width="1.8" stroke-linecap="round"><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/></g>`;
const MOON = `<path d="M15.5 3.5a8.5 8.5 0 1 0 5 13.6A7 7 0 0 1 15.5 3.5z" fill="#c9b8f0"/>`;
const CLOUD = (y = 0, fill = "#b8c2d4") => `<path d="M7 ${18 + y}h10.5a3.5 3.5 0 0 0 .3-7A5 5 0 0 0 8.2 9.7 4.2 4.2 0 0 0 7 ${18 + y}z" fill="${fill}"/>`;
const WX_ICONS = {
  clear: SUN,
  "clear-night": MOON,
  partly: `<g transform="translate(-3 -3) scale(.75)">${SUN}</g>${CLOUD(1)}`,
  "partly-night": `<g transform="translate(-2 -3) scale(.7)">${MOON}</g>${CLOUD(1)}`,
  cloud: CLOUD(-1, "#9aa6bc"),
  fog: `${CLOUD(-4, "#b8c2d4")}<g stroke="#9aa6bc" stroke-width="1.8" stroke-linecap="round"><path d="M5 18h14M7 21h10"/></g>`,
  rain: `${CLOUD(-4, "#9aa6bc")}<g stroke="#4a90d9" stroke-width="1.8" stroke-linecap="round"><path d="M8 17l-1 3M12 17l-1 3M16 17l-1 3"/></g>`,
  snow: `${CLOUD(-4, "#b8c2d4")}<g fill="#7aa7e8"><circle cx="8" cy="18.5" r="1.3"/><circle cx="12" cy="20.5" r="1.3"/><circle cx="16" cy="18.5" r="1.3"/></g>`,
  storm: `${CLOUD(-4, "#7d8799")}<path d="M12.5 15l-3 4.5h2.5l-1.5 3.5 4-5h-2.5l1.5-3z" fill="#f6c75f"/>`,
  indoor: `<path d="M3 13a9 7 0 0 1 18 0v6H3z" fill="#a9b6cc"/><path d="M3 13a9 7 0 0 1 18 0" fill="none" stroke="#7d8aa3" stroke-width="1.5"/><g stroke="#ffffff" stroke-opacity=".7" stroke-width="1.2"><path d="M7.5 8.2v10.8M12 6v13M16.5 8.2v10.8"/></g>`,
};
const WX_LABEL = { clear: "Clear", "clear-night": "Clear", partly: "Partly cloudy", "partly-night": "Partly cloudy", cloud: "Cloudy", fog: "Fog", rain: "Rain", snow: "Snow", storm: "Thunderstorms", indoor: "Indoors" };
function wxIcon(cond) { return `<svg class="wx-icon" viewBox="0 0 24 24" aria-hidden="true">${WX_ICONS[cond] || ""}</svg>`; }
function wxRough(w) { return w && !w.indoor && (w.wind >= 15 || (w.precip ?? 0) >= 50 || w.temp <= 25 || w.cond === "snow" || w.cond === "storm"); }
function wxCell(w) {
  if (!w) return `<td class="muted" title="Forecast not available yet">—</td>`;
  if (w.indoor) return `<td class="wx" title="Indoors"><span class="wx-in">${wxIcon("indoor")}<span><b>Indoors</b></span></span></td>`;
  const tip = `${WX_LABEL[w.cond]}, ${w.temp}°F, wind ${w.wind} mph, ${w.precip ?? 0}% chance of precipitation at kickoff`;
  return `<td class="wx${wxRough(w) ? " wx-rough" : ""}" title="${esc(tip)}"><span class="wx-in">${wxIcon(w.cond)}<span><b>${w.temp}°</b><span class="kick">${w.wind} mph · ${w.precip ?? 0}%</span></span></span></td>`;
}

// ------------------------------------------------------------------ player model
function playerLabel(p) { return `${p.name} (${p.pos}, ${p.team})`; }
function injOut(p) { return p.inj && /^(out|ir|pup)/i.test(p.inj.status); }
// Players on IR drop off the weekly injury report, so also go by games actually played:
// 2+ straight team games missed with no injury designation almost always means IR or similar.
function inactive(p) { return !p.inj && (p.missed || 0) >= 2; }
// For hot/cold, risers and suggestions: he played in his team's last game and isn't out or doubtful.
function playedRecently(p) { return !(p.missed >= 1) && !injOut(p) && !(p.inj && /doubtful/i.test(p.inj.status)); }
// Off-season: every regular-season game is final. Nobody has an opponent, so "bye" means "season over".
function offseason() { return !!(D && D.phase === "offseason"); }
function nextSeasonText() {
  const n = D.nextSeason;
  if (!n) return "next season";
  if (!n.kickoff) return `the ${n.season} season`;
  const d = new Date(n.kickoff + "T12:00:00");
  return `the ${n.season} season (kicks off ${d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })})`;
}
function offseasonNotice(what) {
  return `<div class="panel panel-pad off-note"><strong>The ${D.season} season is over.</strong> <span class="muted">${what} returns for Week 1 of ${esc(nextSeasonText())}.</span></div>`;
}
function unavailable(p) {
  return p.bye && !offseason() ? "on bye" : injOut(p) ? "ruled out" : inactive(p) ? `inactive (hasn't played in his team's last ${p.missed} games)` : null;
}
function defFor(p) { return p.bye ? null : D.defenses[p.pos][p.opp]; }
function teamOf(p) { return D.teams[p.team] || {}; }
// Projection: own scoring (60% season, 40% last 3) scaled by how much the opponent allows to the
// position versus league average; the matchup effect is halved and capped at ±25% (small samples).
function project(p, f = state.fmt) {
  const season = pts(p.ppg, f), recent = pts(p.l3, f);
  const base = p.g >= 3 ? 0.6 * season + 0.4 * recent : season;
  if (p.bye) return { base, factor: 1, proj: offseason() && !injOut(p) && !inactive(p) ? base : 0 };
  const d = defFor(p), avg = D.leagueAvg[p.pos][f];
  const raw = avg ? d.fppg[f] / avg : 1;
  const factor = Math.min(1.25, Math.max(0.75, 1 + 0.5 * (raw - 1)));
  const out = injOut(p) || inactive(p) ? 0 : base * factor;
  return { base, factor, proj: out, def: d };
}
function injBadge(p) {
  if (inactive(p)) return `<span class="badge out" title="Hasn't played in his team's last ${p.missed} games">Inactive</span>`;
  if (p.bye && !offseason()) return `<span class="badge out">Bye</span>`;
  if (!p.inj) return p.missed >= 1 ? `<span class="badge q" title="Didn't play in his team's last game${p.injPrev ? ` (Week ${p.injPrev.week}: ${esc(p.injPrev.status)}${p.injPrev.injury ? `, ${esc(p.injPrev.injury)}` : ""})` : ""}">Missed last game</span>` : "";
  return `<span class="badge ${injOut(p) ? "out" : "q"}" title="${esc(p.inj.injury || "")}">${esc(p.inj.status)}</span>`;
}
function oppText(p) { return p.bye ? (offseason() ? "Season over" : "BYE") : `${p.away ? "@" : "vs "}${p.opp}`; }

// ------------------------------------------------------------------ boot
document.addEventListener("error", e => { if (e.target && e.target.tagName === "IMG") e.target.remove(); }, true);
fetch(BASE + "data.json?v=" + encodeURIComponent(window.TSM_BUILD || ""))
  .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
  .then(d => { D = d; boot(); })
  .catch(() => { $("#page").innerHTML = `<p class="empty">This week's data couldn't be loaded. Refresh the page to try again.</p>`; });

function boot() {
  const f = store.get("tsm-fmt", null);
  if (f && D.formats[f]) state.fmt = f;
  for (const p of D.players) { byId.set(p.id, p); byLabel.set(playerLabel(p).toLowerCase(), p); }
  const dl = document.createElement("datalist");
  dl.id = "playerList";
  dl.innerHTML = D.players.map(p => `<option value="${esc(playerLabel(p))}"></option>`).join("");
  document.body.appendChild(dl);

  const fmtButtons = Object.entries(D.formats).map(([k, v]) => `<button type="button" data-fmt="${k}">${v}</button>`).join("");
  $("#fmtSeg").innerHTML = fmtButtons;
  $("#navFmt").innerHTML = `<span>Scoring</span><div class="seg seg-sm" role="group" aria-label="Scoring format">${fmtButtons}</div>`;
  document.addEventListener("click", e => {
    const b = e.target.closest("button[data-fmt]");
    if (b) {
      state.fmt = b.dataset.fmt; store.set("tsm-fmt", state.fmt); render();
      if (signedIn() && account.profile && account.profile.scoring !== state.fmt) saveProfile({ scoring: state.fmt }, null);
      return;
    }
    // Skip link and back-to-top use #page, which isn't a page route: handle them here.
    const skip = e.target.closest("[data-skip]");
    if (skip) { e.preventDefault(); $("#page").focus(); return; }
    const top = e.target.closest("[data-top]");
    if (top) { e.preventDefault(); window.scrollTo({ top: 0, behavior: "smooth" }); $("#page").focus({ preventScroll: true }); return; }
    if (e.target.closest("#nav a")) setMenu(false);
  });
  $("#menuBtn").addEventListener("click", () => setMenu(!document.body.classList.contains("nav-open")));
  document.addEventListener("keydown", e => { if (e.key === "Escape" && document.body.classList.contains("nav-open")) { setMenu(false); $("#menuBtn").focus(); } });
  $("#year").textContent = new Date().getFullYear();
  renderStatus();
  initAuth();
  initConsent();

  const saved = store.get("tsm-ss", null);
  if (saved) { ss.a = byId.get(saved.a) || null; ss.b = byId.get(saved.b) || null; }
  if (!ss.a && !ss.b) {
    const rbs = D.players.filter(p => p.pos === "RB" && !unavailable(p) && playedRecently(p) && p.g >= 4);
    if (rbs.length > 12) { ss.a = rbs[10]; ss.b = rbs[11]; ss.example = true; }
  }

  const page = $("#page");
  page.addEventListener("click", onClick);
  page.addEventListener("input", onInput);
  page.addEventListener("change", onInput);
  page.addEventListener("submit", e => { if (e.target.closest("form[data-newsletter]")) return; e.preventDefault(); onAuthSubmit(e); onSettingsSubmit(e); onImportSubmit(e); onReplySubmit(e); onBetSubmit(e); });
  $("#playerDialog").addEventListener("click", e => {
    if (e.target.id === "playerDialog") return closePlayer();
    onClick(e);
  });
  if (CLEAN) {
    // Old #page links (shared before real URLs) move to their real address. Auth links that put
    // tokens in the hash (#access_token=...) are left for Supabase to read.
    const h = location.hash.slice(1).toLowerCase();
    if (h && !h.includes("=") && isRoute(h)) history.replaceState(null, "", routePath(h));
    window.addEventListener("popstate", () => route(true));
    document.addEventListener("click", e => {
      const a = e.target.closest('a[href^="/"]');
      if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target === "_blank") return;
      const r = a.getAttribute("href").replace(/^\/+|\/+$/g, "").toLowerCase() || "home";
      if (!isRoute(r) || STATIC_ROUTE.test(r)) return;   // player/team pages load as normal pages
      e.preventDefault(); navigate(r);
    });
    cleanLinks();
  } else window.addEventListener("hashchange", () => route(true));
  route(false);
}

// ------------------------------------------------------------------ routing
function route(scroll) {
  const h = currentRoute();
  if (POS.includes(h.toUpperCase())) { state.page = "matchups"; state.pos = h.toUpperCase(); state.sort = null; }
  else if (/^(forum|blog)\/[a-z0-9-]+$/.test(h)) { state.page = "post"; state.slug = h.split("/")[1]; }
  else if (h === "news" || h === "blog") state.page = "forum";
  else if (h === "gambling") state.page = "sports-betting";
  else if (STATIC_ROUTE.test(h)) state.page = "static";
  else state.page = PAGES.includes(h) ? h : (CLEAN && h !== "home" ? "notfound" : "home");
  if (state.page === "matchups" && !POS.includes(state.pos)) state.pos = "QB";
  if (!["login", "signup", "forgot", "reset", "sports-betting", "pro"].includes(state.page)) store.set("tsm-return", null);
  // Each visit to Sports Betting is a fresh look (free accounts get 5 views).
  if (state.page === "sports-betting" && route.last !== "sports-betting") { bet.access = undefined; bet.games = null; }
  route.last = state.page;
  if (["post", "write", "moderate"].includes(state.page)) loadMd();
  const navPage = { post: "forum", write: "forum", moderate: "forum" }[state.page] || state.page;
  document.querySelectorAll("#nav a").forEach(a => {
    if (a.dataset.page === navPage) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
  document.querySelector('#nav a[data-page="matchups"]').setAttribute("href", CLEAN ? routePath(state.pos.toLowerCase()) : "#" + state.pos.toLowerCase());
  // On narrow screens the menu scrolls sideways; keep the current tab in view.
  const cur = document.querySelector("#nav a[aria-current]"), nav = $("#nav");
  if (cur && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = cur.offsetLeft - (nav.clientWidth - cur.offsetWidth) / 2;
  render();
  setMenu(false);
  if (scroll) { window.scrollTo(0, 0); $("#page").focus({ preventScroll: true }); }
  trackPageView(scroll);
}

// Cookie consent (Google Consent Mode). The page head sets the defaults; this records the visitor's choice.
const CONTACT = "thesportsmattress@gmail.com";
function setConsent(analytics) {
  store.set("tsm-consent", { analytics, at: new Date().toISOString() });
  window.dataLayer = window.dataLayer || [];
  if (typeof window.gtag === "function") window.gtag("consent", "update", { analytics_storage: analytics ? "granted" : "denied" });
  window.dataLayer.push({ event: "consent_update", analytics_consent: analytics ? "granted" : "denied" });
  hideCookieBanner();
}
function showCookieBanner() {
  if ($("#cookieBanner")) return;
  const el = document.createElement("section");
  el.id = "cookieBanner"; el.className = "cookie"; el.setAttribute("role", "region"); el.setAttribute("aria-label", "Cookie choices");
  el.innerHTML = `<div class="cookie-inner">
      <p><strong>Cookies.</strong> We use analytics cookies to count visits and see which tools people use. Free pages show ads from Google; Pro members never see ads. We never see what you type. <a href="${CLEAN ? "/privacy/" : "#privacy"}">Privacy</a></p>
      <div class="cookie-actions"><button type="button" class="btn" data-consent="0">Reject</button><button type="button" class="btn primary" data-consent="1">Accept</button></div>
    </div>`;
  document.body.appendChild(el);
  el.addEventListener("click", e => { const b = e.target.closest("[data-consent]"); if (b) setConsent(b.dataset.consent === "1"); });
}
function hideCookieBanner() { const el = $("#cookieBanner"); if (el) el.remove(); }
function initConsent() {
  if (!store.get("tsm-consent", null)) showCookieBanner();
  document.addEventListener("click", e => { if (e.target.closest("[data-cookie-settings]")) showCookieBanner(); });
}

// Analytics: tell Google Tag Manager about page changes made without a full reload.
let lastTracked = "";
function trackPageView(isNavigation) {
  const path = location.pathname + location.hash.replace(/^#(.*=.*)?$/, "");
  if (!isNavigation || path === lastTracked) { lastTracked = path; return; }   // first load is counted by the tag itself
  lastTracked = path;
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({ event: "virtual_page_view", page_path: path, page_location: location.href, page_title: document.title });
}
function render() {
  document.querySelectorAll("button[data-fmt]").forEach(b => b.setAttribute("aria-pressed", b.dataset.fmt === state.fmt));
  const fn = { home: renderHome, matchups: renderMatchups, "start-sit": renderStartSit, "my-team": renderMyTeam,
    players: renderPlayers, schedule: renderSchedule, teams: renderTeams, trade: renderTrade, about: renderAbout, "how-it-works": renderHow, privacy: renderPrivacy, terms: renderTerms,
    login: renderLogin, signup: renderSignup, forgot: renderForgot, reset: renderReset, account: renderAccount,
    forum: renderBlog, "sports-betting": renderGambling, pro: renderPro, post: renderPost, write: renderWrite, moderate: renderModerate, unsubscribe: renderUnsubscribe, notfound: renderNotFound,
    static: () => { if (!$("#page [data-static]")) renderNotFound(); } }[state.page];
  // Use the same search-friendly titles as the pre-built pages.
  const T = window.TSM_TITLES || {};
  if (state.page !== "static") document.title = T[state.page === "matchups" ? state.pos.toLowerCase() : state.page] ||
    `${state.page === "matchups" ? `Week ${D.week} ${state.pos} Matchups` : PAGE_TITLES[state.page]} · The Sports Mattress`;
  const active = document.activeElement && document.activeElement.id;
  const caret = active && document.activeElement.selectionStart;
  fn();
  // Keep typing focus when a filter re-renders the page.
  if (active && active !== "page") {
    const el = document.getElementById(active);
    if (el && el !== document.activeElement && $("#page").contains(el)) {
      el.focus();
      try { if (caret != null) el.setSelectionRange(caret, caret); } catch (e) { /* not a text field */ }
    }
  }
  const pd = $("#playerDialog");
  if (pd.open && pd.dataset.player) fillPlayer(byId.get(pd.dataset.player));
  cleanLinks($("#page")); cleanLinks($("#pdBody"));
  if (state.page === "home" && $("#homePosts")) loadPosts().then(posts => {
    const box = $("#homePosts"); if (!box || !posts.length) return;
    box.hidden = false;
    box.innerHTML = `<div class="section-head"><h2>From the forum</h2><a href="#forum">All threads →</a></div>
      <div class="post-grid">${posts.slice(0, 3).map(p => postCard(p)).join("")}</div>`;
    cleanLinks(box);
  });
}

function setMenu(open) {
  document.body.classList.toggle("nav-open", open);
  const b = $("#menuBtn");
  b.setAttribute("aria-expanded", open); b.setAttribute("aria-label", open ? "Close menu" : "Open menu");
}
// Status bar: when the data was built and when the next scheduled rebuild runs (daily, 5am ET).
function etParts(d) {
  const o = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", hour: "numeric", hourCycle: "h23" })
    .formatToParts(d).map(x => [x.type, x.value]));
  return { wd: o.weekday, h: Number(o.hour) };
}
function nextUpdate(now = new Date()) {
  const d = new Date(now); d.setMinutes(0, 0, 0);
  for (let i = 1; i <= 24 * 8; i++) {
    d.setTime(d.getTime() + 3600e3);
    const { wd, h } = etParts(d);
    if (h === 5) return d;
  }
  return null;
}
function fmtET(d, opts) { return d.toLocaleString("en-US", { timeZone: "America/New_York", ...opts }); }
function renderStatus() {
  const u = new Date(D.updated), n = nextUpdate();
  if (offseason()) {
    $("#statusWeek").textContent = `${D.season} season complete`;
    $("#statusMeta").textContent = D.nextSeason && D.nextSeason.kickoff
      ? `${D.nextSeason.season} season kicks off ${new Date(D.nextSeason.kickoff + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}`
      : `Final ${D.season} numbers · weekly matchups return in Week 1`;
    return;
  }
  $("#statusWeek").textContent = `Week ${D.week} matchups are live`;
  $("#statusMeta").textContent = `Updated ${fmtET(u, { weekday: "short", hour: "numeric", minute: "2-digit" })} ET` +
    (n ? ` · Next full update ${fmtET(n, { weekday: "short", hour: "numeric", minute: "2-digit" })} ET` : "");
}
function methodLink(topic) {
  return `<p class="method-link">How ${topic} work: <a href="#how-it-works">see How It Works</a>.</p>`;
}
function pageHead(eyebrow, title, lede) {
  return `<div class="page-head"><div class="eyebrow">${eyebrow}</div><h1>${title}</h1>${lede ? `<p class="lede">${lede}</p>` : ""}</div>`;
}
function updatedText() {
  const u = new Date(D.updated);
  return `Stats through Week ${D.statsThrough}. Updated ${u.toLocaleString("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })} ET.`;
}

// ------------------------------------------------------------------ events
function onClick(e) {
  const pidEl = e.target.closest("[data-pid]");
  if (pidEl) { e.preventDefault(); return openPlayer(pidEl.dataset.pid); }
  const act = e.target.closest("[data-action]");
  if (act && ACTIONS[act.dataset.action]) { e.preventDefault(); return ACTIONS[act.dataset.action](act); }
  const sortEl = e.target.closest("button[data-sort]");
  if (sortEl) {
    const key = sortEl.dataset.sort;
    if (state.page === "matchups") state.sort = nextSort(state.sort || { key: "rank", dir: -1 }, key, ["player", "opp"]);
    if (state.page === "players") state.pl.sort = nextSort(state.pl.sort, key, ["name", "team", "pos"]);
    if (state.page === "schedule") state.sos.sort = nextSort(state.sos.sort, key, ["team"]);
    if (state.page === "teams") state.tm.sort = nextSort(state.tm.sort, key, ["team"]);
    return render();
  }
  const row = e.target.closest("tr[data-rowpid]");
  if (row) return openPlayer(row.dataset.rowpid);
}
// Re-render after a short pause in typing rather than on every keystroke.
let renderTimer = 0;
function renderSoon() { clearTimeout(renderTimer); renderTimer = setTimeout(render, 160); }
document.addEventListener("keydown", e => {
});
function onInput(e) {
  const t = e.target;
  if (t.id === "mSearch") { state.q = t.value; return renderSoon(); }
  if (t.id === "plSearch") { state.pl.q = t.value; state.pl.limit = 50; return renderSoon(); }
  if (t.id === "plTeam") { state.pl.team = t.value; state.pl.limit = 50; return render(); }
  if (t.id === "proA" || t.id === "proB" || t.id === "proGet") {
    const p = byLabel.get(t.value.trim().toLowerCase());
    if (p && t.id === "proGet") { hub.getIds = [...new Set([...(hub.getIds || []), p.id])].slice(0, 6); render(); return; }
    if (p) { hub[t.id === "proA" ? "a" : "b"] = p; render(); }
    return;
  }
  if (t.id === "pickA" || t.id === "pickB") {
    const slot = t.id === "pickA" ? "a" : "b";
    const v = t.value.trim();
    const p = byLabel.get(v.toLowerCase());
    if (p || !v) { ss[slot] = p || null; ss.example = false; saveSS(); renderSSResult(); }
    return;
  }
  if (t.id === "mtAdd" && e.type === "change") { const p = byLabel.get(t.value.trim().toLowerCase()); if (p) { addToRoster(p); } return; }
  if (t.id === "mtSlots") {
    const team = signedIn() && activeTeam();
    if (team) { team.lineup_format = t.value; saveTeamSoon(team); } else store.set("tsm-slots", t.value);
    return render();
  }
  if (t.id === "teamPick" && e.type === "change") { setActiveTeam(t.value); return; }
  if (t.id === "tradePartner" && e.type === "change") { store.set("tsm-trade-partner", t.value); return render(); }
  if (t.id === "tradeGive" || t.id === "tradeGet") {
    const p = byLabel.get(t.value.trim().toLowerCase());
    if (p) tradeAdd(t.id === "tradeGive" ? "give" : "get", p);
    return;
  }
}
const ACTIONS = {
  pos(el) { navigate(el.dataset.v.toLowerCase()); },
  plpos(el) { state.pl.pos = el.dataset.v; state.pl.limit = 50; render(); },
  plmore() { state.pl.limit += 50; render(); },
  plall() { state.pl.limit = 1e9; render(); },
  sospos(el) { state.sos.pos = el.dataset.v; render(); },
  swap() { [ss.a, ss.b] = [ss.b, ss.a]; saveSS(); renderStartSit(); },
  close() { closePlayer(); },
  compare(el) {
    const p = byId.get(el.dataset.id); if (!p) return;
    if (ss.example || !ss.a) { ss.a = p; if (ss.example) ss.b = null; }
    else if (ss.a.id !== p.id) ss.b = p;
    ss.example = false; saveSS(); closePlayer(); navigate("start-sit"); if (state.page === "start-sit") render();
  },
  roster(el) {
    const p = byId.get(el.dataset.id); if (!p) return;
    const r = roster();
    if (!r.example && r.ids.includes(p.id)) removeFromRoster(p.id); else addToRoster(p);
    render();
  },
  rmroster(el) { removeFromRoster(el.dataset.id); render(); },
  clearroster() { if (!signedIn()) { store.set("tsm-sleeper", null); store.set("tsm-link", null); } setRosterIds([]); render(); },
  keepexample() { setRosterIds(exampleRoster().map(p => p.id)); render(); },
  addroster() { const el = $("#mtAdd"); const p = el && byLabel.get(el.value.trim().toLowerCase()); if (p) addToRoster(p); },
  tadd(el) { const p = byId.get(el.dataset.id); if (p) tradeAdd(el.dataset.side, p); },
  trm(el) { tradeRemove(el.dataset.side, el.dataset.id); },
  tswap() { const t = tradeState(); store.set("tsm-trade", { give: t.get, get: t.give }); render(); },
  tclear() { store.set("tsm-trade", { give: [], get: [] }); render(); },
  tkeep() { const t = tradeState(); store.set("tsm-trade", { give: t.give, get: t.get }); render(); },
};

// ------------------------------------------------------------------ HOME
// ESPN team logo codes (nflverse uses the same images).
const ESPN = { LA: "lar", WAS: "wsh" };
function teamLogo(abbr, size) {
  const code = (ESPN[abbr] || abbr).toLowerCase();
  return `<span class="tlogo${size ? " " + size : ""}" aria-hidden="true">${esc(abbr)}<img src="https://a.espncdn.com/i/teamlogos/nfl/500/${code}.png" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"></span>`;
}
function playerRow(p, right) {
  return `<div class="list-row">
    <div class="pcell">${avatar(p)}<span class="meta">${plink(p)}<small>${p.pos} · ${esc(p.team)} · ${esc(oppText(p))}</small></span></div>
    <div class="right">${right}</div></div>`;
}
function listPanel(items, empty) { return `<div class="panel list">${items.length ? items.join("") : `<p class="empty">${empty}</p>`}</div>`; }
function shareRisers(key, positions, minJump) {
  return D.players.filter(p => positions.includes(p.pos) && p.g >= 4 && !unavailable(p) && playedRecently(p)).map(p => {
    const s = p.season[key], r = p.recent[key];
    return { p, s, r, d: s != null && r != null ? r - s : -1 };
  }).filter(x => x.d >= minJump).sort((a, b) => b.d - a.d).slice(0, 8);
}

function renderHomeOffseason() {
  const f = state.fmt;
  const leaders = POS.map(pos => {
    const list = D.players.filter(p => p.pos === pos && p.g >= 8).sort((a, b) => pts(b.ppg, f) - pts(a.ppg, f)).slice(0, 5);
    return `<article class="panel mcard"><div class="mcard-head"><h3>${pos}</h3><a href="#players" class="muted" style="font-size:13px">All players →</a></div>
      <ol>${list.map((p, i) => `<li><span class="rchip" style="background:${rankColor(32 - i * 2)}">${i + 1}</span><span class="faces">${avatar(p)}</span>
        <span class="who">${plink(p)}<small class="opp-line">${teamLogo(p.team, "sm")}<b>${esc(p.team)}</b> · ${f1(pts(p.ppg, f))} pts/g · ${p.g} games</small></span></li>`).join("")}</ol></article>`;
  }).join("");
  const def = POS.map(pos => {
    const rows = Object.entries(D.defenses[pos]).sort((a, b) => b[1].rank[f] - a[1].rank[f]);
    const item = ([t, d]) => `<li><span class="rchip" style="background:${rankColor(d.rank[f])}">${d.rank[f]}</span><span class="faces">${teamLogo(t)}</span>
      <span class="who"><b>${esc(D.teams[t].name)}</b><small>${f1(d.fppg[f])} pts allowed/g to ${pos}s</small></span></li>`;
    return `<article class="panel mcard"><div class="mcard-head"><h3>vs ${pos}</h3><a href="#${pos.toLowerCase()}" class="muted" style="font-size:13px">Full rankings →</a></div>
      <ol>${rows.slice(0, 3).map(item).join("")}${rows.slice(-2).map(item).join("")}</ol></article>`;
  }).join("");
  $("#page").innerHTML = `
    <section class="hero">
      <div class="hero-main">
        <div class="hero-quilt" aria-hidden="true">${Array.from({ length: 18 }, (_, i) => `<i style="background:${scaleColor(i % 6, 0, 2.5, 5)}"></i>`).join("")}</div>
        <div class="eyebrow">${D.season} season · final</div>
        <h1>The ${D.season} season is in the books</h1>
        <p>Weekly matchup charts, start/sit calls and lineups return for Week 1 of ${esc(nextSeasonText())}. Until then: final defense rankings, season leaders, usage stats, and a Trade Analyzer for keeper and dynasty deals.</p>
        <div class="hero-actions"><a class="btn" href="#trade">Trade Analyzer</a><a class="btn" href="#players">Player usage</a><a class="btn ghost" href="#qb">Defense rankings</a></div>
      </div>
      <div class="hero-side"><div class="stat-tiles">
        <div class="panel tile"><span class="k">Next kickoff</span><span class="v" style="font-size:22px">${D.nextSeason && D.nextSeason.kickoff ? new Date(D.nextSeason.kickoff + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "TBA"}</span><span class="s">${D.nextSeason ? `${D.nextSeason.season} season` : "Schedule not out yet"}</span></div>
        <div class="panel tile"><span class="k">Players tracked</span><span class="v">${D.players.length}</span><span class="s">Full ${D.season} season</span></div>
      </div></div>
    </section>
    <section class="section"><div class="section-head"><h2>${D.season} season leaders</h2><span class="muted" style="font-size:13px">${esc(fmtLabel())} points per game, 8+ games</span></div>
      <div class="grid-4">${leaders}</div></section>
    <section class="section"><div class="section-head"><h2>Softest and toughest defenses</h2><span class="muted" style="font-size:13px">Top 3 and bottom 2 by ${esc(fmtLabel())} points allowed</span></div>
      <div class="grid-4">${def}</div></section>`;
}

function renderHome() {
  if (offseason()) return renderHomeOffseason();
  const f = state.fmt;
  const playing = Object.entries(D.teams).filter(([, t]) => t.opp);
  const byes = Object.entries(D.teams).filter(([, t]) => !t.opp).map(([k]) => k);
  // Hero tiles: this week's headline spots.
  const shootout = playing.filter(([, t]) => t.total != null && !t.away).sort((a, b) => b[1].total - a[1].total)[0];
  const starters = D.players.filter(p => !unavailable(p) && playedRecently(p) && p.g >= 3);
  const smash = starters.filter(p => p.ppg.ppr >= 10)
    .sort((a, b) => defFor(b).rank[f] - defFor(a).rank[f] || project(b).proj - project(a).proj)[0];
  // Fade: a mid-range starter (8–12 PPR pts/g, so the pick stays the same in every format) with the toughest matchup.
  const fade = starters.filter(p => p.ppg.ppr >= 8 && p.ppg.ppr <= 12)
    .sort((a, b) => defFor(a).rank[f] - defFor(b).rank[f] || b.ppg.ppr - a.ppg.ppr)[0];
  // Teams on bye file no injury report, so skip anyone who sat out his team's most recent game.
  const byeStars = D.players.filter(p => p.bye && !p.inj && !p.missed).sort((a, b) => b.ppg.ppr - a.ppg.ppr).slice(0, 3);
  const tileName = p => `<span class="v tile-name">${plink(p)}</span>`;
  const quilt = Array.from({ length: 18 }, (_, i) => `<i style="background:${scaleColor(i % 6, 0, 2.5, 5)};animation-delay:${(i * 0.37) % 3}s"></i>`).join("");

  // Snap share risers (all skill positions).
  const snapUp = shareRisers("snap", ["RB", "WR", "TE"], 0.06).map(x => playerRow(x.p,
    `<span class="up">${pct(x.s)} → ${pct(x.r)}</span><small>snap share, last 3</small>`));
  // Target share risers.
  const tgtUp = shareRisers("tgtShare", ["RB", "WR", "TE"], 0.04).map(x => playerRow(x.p,
    `<span class="up">${pct(x.s)} → ${pct(x.r)}</span><small>target share, last 3 · ${f1(x.p.l3use.tgt ?? x.p.use.tgt)} tgt/g</small>`));
  // Injury report (fantasy starters, chosen by PPR average so the list is the same in every format).
  // This week's Out / Doubtful / Questionable only (no IR); when there are more than fit, the
  // most important (highest-scoring) players win the spots.
  const inj = D.players.filter(p => p.inj && /^(out|doubtful|questionable)/i.test(p.inj.status) && p.ppg.ppr >= 6)
    .sort((a, b) => b.ppg.ppr - a.ppg.ppr).slice(0, 10)
    .map(p => `<div class="list-row">
      <div class="pcell">${avatar(p)}<span class="meta">${plink(p)}<small>${p.pos} · ${esc(p.team)} · ${f1(pts(p.ppg, f))} pts/g</small></span></div>
      <div class="right">${injBadge(p)}<small>${esc(p.inj.injury || "")}</small></div></div>`);
  const filed = (D.injuryTeams || []).length;
  const injNote = filed < 32 ? `<p class="inj-note">Week ${D.week} reports are in for <b>${filed} of 32</b> teams. The rest post later in the week; the site updates every morning at 5am ET.</p>` : "";

  // Signed-in watchlist.
  const watched = [...account.watch].map(id => byId.get(id)).filter(Boolean);
  const watchHtml = !watched.length ? "" : `<section class="section"><div class="section-head"><h2>Your watchlist</h2><a href="#account">Manage →</a></div>
    <div class="watch-grid">${watched.map(p => { const d = defFor(p), fm = formOf(playerModel(f).byId.get(p.id)); return `<div class="panel watch-card">
      <div class="pcell">${avatar(p)}<span class="meta">${plink(p)}<small class="pline">${p.pos} · ${teamLogo(p.team, "sm")}${esc(p.team)} ${p.bye ? "· BYE" : `${p.away ? "@" : "vs"} ${teamLogo(p.opp, "sm")}${esc(p.opp)}`}</small></span></div>
      <div class="watch-stats">${d ? rankChip(d.rank[f], `Matchup rank vs ${p.pos}`) : ""}<span><b>${unavailable(p) ? "—" : f1(project(p).proj)}</b><small>proj</small></span><span class="tag ${fm.cls}">${fm.label}</span>${injBadge(p)}</div></div>`; }).join("")}</div></section>`;

  // Hot and cold: last 3 games vs season average.
  const form = D.players.filter(p => p.g >= 5 && !p.bye && playedRecently(p)).map(p => {
    const s = pts(p.ppg, f), r = pts(p.l3, f);
    return { p, s, r, d: r - s };
  });
  const hot = form.filter(x => x.r >= 10 && x.d >= 3 && x.r >= x.s * 1.2).sort((a, b) => b.d - a.d).slice(0, 8)
    .map(x => playerRow(x.p, `<span class="up">▲ ${f1(x.r)}</span><small>last 3 · season ${f1(x.s)}</small>`));
  const cold = form.filter(x => x.s >= 10 && x.d <= -3 && x.r <= x.s * 0.8 && !injOut(x.p)).sort((a, b) => a.d - b.d).slice(0, 8)
    .map(x => playerRow(x.p, `<span class="down">▼ ${f1(x.r)}</span><small>last 3 · season ${f1(x.s)}</small>`));

  const best = POS.map(pos => {
    const rows = D.positions[pos].rows.filter(r => !r.bye).sort((a, b) => b.def.rank[f] - a.def.rank[f]).slice(0, 5);
    return `<article class="panel mcard">
      <div class="mcard-head"><h3>${pos}</h3><a href="#${pos.toLowerCase()}" class="muted" style="font-size:13px">Full chart →</a></div>
      <ol>${rows.map(r => `<li>${rankChip(r.def.rank[f], `${r.opp} rank vs ${pos}`)}
        <span class="faces">${facesHtml(r, 2)}</span>
        <span class="who">${namesHtml(r)}<small class="opp-line">${r.away ? "@" : "vs"} ${teamLogo(r.opp, "sm")}<b>${esc(r.opp)}</b> · ${f1(r.def.fppg[f])} allowed</small></span></li>`).join("")}</ol>
    </article>`;
  }).join("");

  // Game slate.
  const seen = new Set(), games = [];
  for (const [abbr, t] of playing) {
    if (seen.has(abbr)) continue;
    seen.add(abbr); seen.add(t.opp);
    const away = t.away ? abbr : t.opp, home = t.away ? t.opp : abbr;
    games.push({ away, home, A: D.teams[away], H: D.teams[home], kick: t.kick });
  }
  games.sort((a, b) => (a.kick || "").localeCompare(b.kick || ""));
  const [iMin, iMid, iMax] = stops(playing.map(([, t]) => t.implied));
  const teamRow = (abbr, t) => `<div class="game-row">${teamLogo(abbr)}<b>${esc(abbr)}</b>
      <span class="track"><i style="width:${t.implied != null ? Math.min(100, t.implied / 35 * 100) : 0}%;background:${scaleColor(t.implied, iMin, iMid, iMax)}"></i></span>
      <span class="num">${t.implied != null ? f1(t.implied) : "—"}</span></div>`;
  const slate = games.map(g => {
    const fav = g.H.spread != null ? (g.H.spread < 0 ? `${g.home} ${g.H.spread}` : g.H.spread > 0 ? `${g.away} ${-g.H.spread}` : "Pick'em") : "";
    return `<article class="panel game">
      <div class="game-top"><span>${esc(kickLabel(g.kick, true))}${g.H.roof === "dome" || g.H.roof === "closed" ? " · Dome" : ""}</span>
      <span>${g.H.total != null ? `O/U ${g.H.total}` : ""}${fav ? ` · ${esc(fav)}` : ""}</span></div>
      ${teamRow(g.away, g.A)}${teamRow(g.home, g.H)}
    </article>`;
  }).join("");

  $("#page").innerHTML = `
    <section class="hero">
      <div class="hero-main">
        <div class="hero-quilt" aria-hidden="true">${quilt}</div>
        <div class="eyebrow">${D.season} season · Week ${D.week}</div>
        <h1>Week ${D.week} matchups are in</h1>
        <p>Every defense ranked by what it gives up to QBs, RBs, WRs and TEs, plus start/sit calls, snap and target shares, and rest-of-season schedules. ${esc(updatedText())}</p>
        <div class="hero-actions">
          <a class="btn" href="#${state.pos.toLowerCase()}">Matchup charts</a>
          <a class="btn" href="#start-sit">Start / Sit</a>
          <a class="btn ghost" href="#my-team">Set my lineup</a>
        </div>
      </div>
      <div class="hero-side">
        <div class="stat-tiles">
          <div class="panel tile"><span class="k">Shootout of the week</span>${shootout ? `
            <span class="v tile-game">${teamLogo(shootout[1].opp, "sm")}${esc(shootout[1].opp)} <span class="at">@</span> ${teamLogo(shootout[0], "sm")}${esc(shootout[0])}</span>
            <span class="s">O/U ${shootout[1].total} · ${esc(shootout[1].opp)} ${f1(D.teams[shootout[1].opp].implied)}, ${esc(shootout[0])} ${f1(shootout[1].implied)} projected</span>` :
            `<span class="v">—</span><span class="s">Betting lines aren't posted yet</span>`}</div>
          <div class="panel tile tile-good"><span class="k">Smash spot</span>${smash ? `${tileName(smash)}
            <span class="s">${smash.pos} · ${esc(oppText(smash))} · rank ${defFor(smash).rank[f]} of 32 vs ${smash.pos}s · ${f1(project(smash).proj)} proj</span>` : `<span class="v">—</span>`}</div>
          <div class="panel tile tile-bad"><span class="k">Fade alert</span>${fade ? `${tileName(fade)}
            <span class="s">${fade.pos} · ${esc(oppText(fade))} · rank ${defFor(fade).rank[f]} of 32 vs ${fade.pos}s · ${f1(pts(fade.ppg, f))} pts/g average</span>` : `<span class="v">—</span>`}</div>
          <div class="panel tile"><span class="k">Stars on bye</span>${byeStars.length ? `
            <span class="tile-list">${byeStars.map(p => `<span>${plink(p)} <small>${p.pos} · ${esc(p.team)} · ${f1(pts(p.ppg, f))}</small></span>`).join("")}</span>
            <span class="s">${byes.length} teams off: ${esc(byes.join(", "))}</span>` : `<span class="v">None</span><span class="s">All 32 teams play in Week ${D.week}</span>`}</div>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="section-head"><h2>Best matchups this week</h2><span class="muted" style="font-size:13px">Rank 32 = defense allows the most ${esc(fmtLabel())} points to the position</span></div>
      <div class="grid-4">${best}</div>
    </section>

    ${newsletterBox("home")}

    ${watchHtml}
    <section class="grid-2" style="align-items:start">
      <div class="section"><div class="section-head"><h2>Usage risers</h2><span class="muted" style="font-size:13px">Snap share, last 3 vs season</span></div>
        ${listPanel(snapUp, "No big snap-share jumps this week.")}</div>
      <div class="section"><div class="section-head"><h2>Injury report</h2><span class="muted" style="font-size:13px">Week ${D.week}, fantasy starters</span></div>
        <div class="panel list inj-panel">${injNote}${inj.length ? inj.join("") : `<p class="empty">No fantasy-relevant players are listed out or questionable yet.</p>`}</div></div>
    </section>

    <section class="grid-3" style="align-items:start">
      <div class="section"><div class="section-head"><h2>Target share risers</h2><a href="#players">All players →</a></div>
        ${listPanel(tgtUp, "No big target-share jumps this week.")}</div>
      <div class="section"><div class="section-head"><div class="hc-head"><span class="hc-dot" style="background:var(--s-green)"></span><h2>Hot</h2></div><span class="muted" style="font-size:13px">Last 3 games</span></div>
        ${listPanel(hot, "Nobody is running hot right now.")}</div>
      <div class="section"><div class="section-head"><div class="hc-head"><span class="hc-dot" style="background:var(--s-red)"></span><h2>Cold</h2></div><span class="muted" style="font-size:13px">Last 3 games</span></div>
        ${listPanel(cold, "Nobody is in a slump right now.")}</div>
    </section>


    <section class="section" id="homePosts" hidden></section>

    <section class="section">
      <div class="section-head"><h2>Game slate</h2><span class="muted" style="font-size:13px">Projected points from the betting line</span></div>
      <div class="slate">${slate || `<p class="empty">The schedule for this week isn't out yet.</p>`}</div>
    </section>`;
}

// Player cell for the matchup charts: stacked headshots, names, team logo.
function facesHtml(r, max = 9) {
  const ids = r.ids || [];
  return r.players.slice(0, max).map((n, i) => {
    const p = ids[i] && byId.get(ids[i]);
    return p ? avatar(p) : `<span class="avatar" aria-hidden="true">${esc(initials(n.replace(".", "")))}</span>`;
  }).join("");
}
function chartPlayerCell(r) {
  const faces = facesHtml(r);
  return `<div class="chart-player"><span class="faces">${faces}</span>
    <span class="meta"><span class="names">${namesHtml(r)}</span><small class="team-line">${teamLogo(r.team, "sm")}${esc(r.team)}</small></span></div>`;
}
function namesHtml(r) {
  const ids = r.ids || [];
  return r.players.map((n, i) => ids[i] && byId.get(ids[i]) ? plink(byId.get(ids[i]), n) : `<b>${esc(n)}</b>`).join(" / ");
}

// ------------------------------------------------------------------ MATCHUPS
function renderDefenseRankings() {
  const pos = state.pos, f = state.fmt, block = D.positions[pos];
  const rows = Object.entries(D.defenses[pos]).sort((a, b) => b[1].rank[f] - a[1].rank[f]);
  const st = { fppg: stops(rows.map(r => r[1].fppg[f])) };
  block.columns.forEach(c => { st[c.key] = stops(rows.map(r => (r[1].stats || {})[c.key])); });
  $("#page").innerHTML = `
    ${pageHead(`${D.season} final · ${esc(fmtLabel())}`, `${pos} Defense Rankings`, `Every defense ranked by what it allowed to ${POS_NAME[pos]} over the full ${D.season} season.`)}
    ${offseasonNotice("The weekly matchup chart")}
    <div class="controls"><div class="seg seg-lg" role="group" aria-label="Position">${POS.map(p => `<button type="button" data-action="pos" data-v="${p}" aria-pressed="${p === pos}">${p}</button>`).join("")}</div></div>
    <div class="legend"><span>Tough</span><span class="bar" aria-hidden="true"></span><span>Soft</span><span>Rank 1 = fewest ${esc(fmtLabel())} points allowed to ${POS_NAME[pos]}, 32 = most</span></div>
    <div class="table-box"><table>
      <thead><tr><th class="sticky l" scope="col">Defense</th><th scope="col">Rank</th><th scope="col">FPPG</th>${block.columns.map(c => `<th scope="col">${c.label}</th>`).join("")}</tr></thead>
      <tbody>${rows.map(([t, d]) => `<tr><td class="sticky l"><span class="team-cell">${teamLogo(t)}<span><b>${esc(t)}</b> <span class="team-tag">${esc(D.teams[t].name)}</span></span></span></td>
        <td class="scale rank" style="background:${rankColor(d.rank[f])}">${d.rank[f]}</td>
        <td class="scale" style="background:${scaleColor(d.fppg[f], ...st.fppg)}">${f1(d.fppg[f])}</td>
        ${block.columns.map(c => { const v = (d.stats || {})[c.key]; return v == null ? "<td>—</td>" : `<td class="scale" style="background:${scaleColor(v, ...st[c.key], YELLOW)}">${Number(v).toFixed(c.dp)}</td>`; }).join("")}</tr>`).join("")}</tbody>
    </table></div>
    ${methodLink("matchup charts")}`;
}

function renderMatchups() {
  if (offseason()) return renderDefenseRankings();
  const pos = state.pos, f = state.fmt;
  const block = D.positions[pos];
  const cols = [
    { key: "player", label: pos, cls: "sticky l" },
    { key: "opp", label: "Opp" },
    { key: "rank", label: "Rank" },
    { key: "fppg", label: "FPPG" },
    { key: "pa", label: `PA Wk ${D.prevWeek}` },
    ...block.columns.map(c => ({ key: c.key, label: c.label, dp: c.dp, stat: true })),
    { key: "wx", label: "Weather" },
    { key: "implied", label: "Team Tot" },
  ];
  const val = (r, key) => {
    const d = r.def;
    switch (key) {
      case "player": return r.players.join("/");
      case "opp": return r.opp;
      case "implied": return (D.teams[r.team] || {}).implied;
      case "wx": { const w = (D.teams[r.team] || {}).wx; return !w ? null : w.indoor ? 200 : w.temp; }
      case "rank": return d.rank[f];
      case "fppg": return d.fppg[f];
      case "pa": return d.pa ? d.pa.pts[f] : null;
      default: return d.stats[key];
    }
  };
  const playing = block.rows.filter(r => !r.bye), byes = block.rows.filter(r => r.bye);
  const sort = state.sort || { key: "rank", dir: -1 };
  playing.sort((a, b) => cmp(val(a, sort.key), val(b, sort.key), sort.dir) || val(b, "fppg") - val(a, "fppg"));
  const st = { rank: [1, 16.5, 32], fppg: stops(playing.map(r => r.def.fppg[f])),
    pa: stops(playing.filter(r => r.def.pa).map(r => r.def.pa.pts[f])), implied: stops(playing.map(r => val(r, "implied"))) };
  cols.filter(c => c.stat).forEach(c => { st[c.key] = stops(playing.map(r => r.def.stats[c.key])); });
  const q = state.q.trim().toLowerCase();
  const hit = r => !q || r.players.join(" ").toLowerCase().includes(q) || r.team.toLowerCase() === q || (r.opp && r.opp.toLowerCase() === q);

  const body = playing.map(r => {
    const d = r.def, imp = val(r, "implied");
    return `<tr class="${hit(r) ? "" : "dim"}">
      <td class="sticky l">${chartPlayerCell(r)}</td>
      <td><span class="opp-cell">${teamLogo(r.opp)}<span><b>${r.away ? "@" : ""}${esc(r.opp)}</b><span class="kick">${esc(kickLabel(r.kick))}</span></span></span></td>
      <td class="scale rank" style="background:${rankColor(d.rank[f])}">${d.rank[f]}</td>
      <td class="scale" style="background:${scaleColor(d.fppg[f], ...st.fppg)}">${f1(d.fppg[f])}</td>
      ${d.pa ? `<td class="scale pa" style="background:${scaleColor(d.pa.pts[f], ...st.pa)}">${f1(d.pa.pts[f])}<small>(${esc(d.pa.who)})</small></td>` : `<td>BYE</td>`}
      ${cols.filter(c => c.stat).map(c => `<td class="scale" style="background:${scaleColor(d.stats[c.key], ...st[c.key], YELLOW)}">${Number(d.stats[c.key]).toFixed(c.dp)}</td>`).join("")}
      ${wxCell((D.teams[r.team] || {}).wx)}
      <td class="${imp != null ? "scale" : ""}" style="${imp != null ? `background:${scaleColor(imp, ...st.implied, YELLOW)}` : ""}">${imp != null ? f1(imp) : "—"}</td>
    </tr>`;
  }).join("") + byes.map(r => `<tr class="bye ${hit(r) ? "" : "dim"}"><td class="sticky l" style="background:var(--bye)">${chartPlayerCell(r)}</td>
      <td>BYE</td><td>BYE</td><td>BYE</td><td>BYE</td>${cols.filter(c => c.stat).map(() => "<td></td>").join("")}<td></td><td></td></tr>`).join("");

  const downloads = window.TSM_DOWNLOADS ? `<div class="controls"><span class="muted" style="font-size:14px">Download spreadsheets:</span>${
    Object.values(D.formats).map(l => `<a class="btn small" href="${BASE}Week_${D.week}_Matchups_${l.replace(/ /g, "_")}.xlsx">${l} .xlsx</a>`).join("")}</div>` : "";

  $("#page").innerHTML = `
    ${pageHead(`Week ${D.week} · ${esc(fmtLabel())}`, `${pos} Matchups`, `How each team's ${POS_NAME[pos]} line up against this week's opponent. ${esc(updatedText())}`)}
    <div class="controls">
      <div class="seg seg-lg" role="group" aria-label="Position">${POS.map(p => `<button type="button" data-action="pos" data-v="${p}" aria-pressed="${p === pos}">${p}</button>`).join("")}</div>
      <input id="mSearch" type="search" placeholder="Find a player or team" aria-label="Find a player or team" value="${esc(state.q)}">
    </div>
    <div class="legend"><span>Tough matchup</span><span class="bar" aria-hidden="true"></span><span>Great matchup</span><span>Rank 1 = fewest ${esc(fmtLabel())} points allowed to ${POS_NAME[pos]}, 32 = most</span></div>
    <div class="chart-key">
      <p><b>Team Tot</b> = the team's projected points from the betting line. <b>Weather</b> = kickoff forecast; yellow means rough conditions (15+ mph wind, 50%+ rain or snow, or 25°F and below).</p>
    </div>
    <div class="table-box"><table>
      <thead><tr>${cols.map(c => `<th class="${c.cls || ""}" scope="col"${c.key === "implied" ? ' title="Projected points for this team, from the betting line"' : c.key === "wx" ? ' title="Kickoff forecast"' : ""}>${sortBtn(c.key, c.label, state.sort)}</th>`).join("")}</tr></thead>
      <tbody>${body}</tbody></table></div>
    ${downloads}
    ${methodLink("matchup charts")}`;
}

// ------------------------------------------------------------------ START / SIT
function saveSS() { store.set("tsm-ss", { a: ss.a && ss.a.id, b: ss.b && ss.b.id }); }
function renderStartSit() {
  if (offseason()) {
    $("#page").innerHTML = `${pageHead(`${D.season} season · final`, "Start / Sit", "Compare any two players, at any position, with a matchup-adjusted verdict.")}
      ${offseasonNotice("Start / Sit")}
      <p class="muted">In the meantime, the <a href="#trade">Trade Analyzer</a> compares players on full-season value, and <a href="#players">Player usage</a> has every player's ${D.season} numbers.</p>`;
    return;
  }
  $("#page").innerHTML = `
    ${pageHead(`Week ${D.week} · ${esc(fmtLabel())}`, "Start / Sit", "Compare any two players, at any position. The call weighs each player's own scoring and usage against this week's matchup.")}
    <div class="pickers">
      <div class="picker"><label for="pickA">Player 1</label><input id="pickA" type="search" list="playerList" placeholder="Type a name" autocomplete="off" value="${ss.a ? esc(playerLabel(ss.a)) : ""}"></div>
      <button type="button" class="swap" data-action="swap" aria-label="Swap players" title="Swap players">⇄</button>
      <div class="picker"><label for="pickB">Player 2</label><input id="pickB" type="search" list="playerList" placeholder="Type a name" autocomplete="off" value="${ss.b ? esc(playerLabel(ss.b)) : ""}"></div>
    </div>
    <p class="example" id="ssExample" ${ss.example ? "" : "hidden"}>Example comparison. Type any two players above to compare your own.</p>
    <div id="verdict" class="verdict" aria-live="polite"></div>
    <div class="table-box"><table class="cmp" id="cmp"><tbody></tbody></table></div>
    ${methodLink("Start / Sit projections")}
    ${startSitSheet()}`;
  renderSSResult();
  cleanLinks($("#page"));
}

// Week N cheat sheet: every fantasy-relevant player ranked by projection, with a start / flex / sit call.
// Same lines as the pre-built player pages (START_LINES in build.py).
const START_LINES = { QB: [12, 18], RB: [24, 36], WR: [30, 42], TE: [12, 18] };
function startSitSheet() {
  const f = state.fmt;
  const blocks = POS.map(pos => {
    const ranked = D.players.filter(p => p.pos === pos).map(p => ({ p, x: project(p, f).proj }))
      .filter(r => r.x > 0).sort((a, b) => b.x - a.x);
    const rows = ranked.map((r, i) => ({ ...r, rank: i + 1 })).filter(r => r.p.g >= 3 && r.p.ppg.ppr >= 3);
    if (!rows.length) return "";
    const [st, fl] = START_LINES[pos];
    const call = k => k <= st ? ["Start", "good"] : k <= fl ? [pos === "QB" || pos === "TE" ? "Streamer" : "Flex", "mid"] : ["Sit", "bad"];
    return `<h3>${pos}</h3><div class="table-box"><table><thead><tr><th scope="col">Rank</th><th scope="col">Player</th><th scope="col">Opp</th>
      <th scope="col">Proj (${esc(fmtLabel())})</th><th scope="col">Call</th></tr></thead><tbody>${rows.map(r => {
        const [c, cls] = call(r.rank);
        return `<tr><td>${r.rank}</td><td>${plink(r.p)} <small class="muted">${esc(r.p.team)}</small> ${injBadge(r.p)}</td>
          <td>${oppText(r.p)}</td><td>${r.x.toFixed(1)}</td><td><span class="tag ${cls}">${c}</span></td></tr>`; }).join("")}</tbody></table></div>`;
  }).join("");
  return blocks ? `<section class="ss-sheet"><h2>Week ${D.week} start/sit cheat sheet</h2>
    <p class="muted">Our call for every fantasy-relevant player this week, ranked by matchup-adjusted projection. Tap a name for the full breakdown.</p>${blocks}</section>` : "";
}

function verdictFor(A, B, f) {
  const pa = project(A, f), pb = project(B, f);
  const ua = unavailable(A), ub = unavailable(B);
  const reasons = [];
  if (ua && ub) return { cls: "none", call: "Neither can play", margin: `${A.name} is ${ua} and ${B.name} is ${ub}.`, reasons, pa, pb };
  if (ua || ub) {
    const [W, why, L] = ua ? [B, ua, A] : [A, ub, B];
    return { cls: "", call: `Start ${W.name}`, margin: `${L.name} is ${why} this week.`, reasons, pa, pb, winner: W };
  }
  const W = pa.proj >= pb.proj ? A : B, L = W === A ? B : A;
  const pw = W === A ? pa : pb, pl = W === A ? pb : pa;
  const diff = pw.proj - pl.proj, toss = diff < 1, fl = D.formats[f];
  const rw = pw.def.rank[f], rl = pl.def.rank[f];
  if (Math.abs(rw - rl) >= 4) {
    const bp = rw > rl ? W : L, other = bp === W ? L : W;
    reasons.push(`${bp.name} has the better matchup: ${bp.opp} is ${ordinal(33 - Math.max(rw, rl))} most generous to ${bp.pos}s, while ${other.opp} is ${ordinal(33 - Math.min(rw, rl))} against ${other.pos}s.`);
  } else {
    reasons.push(`Similar matchups: ${W.opp} ranks ${rw} and ${L.opp} ranks ${rl} of 32 in ${fl} points allowed to the position.`);
  }
  const saidForm = new Set();
  if (Math.abs(pw.base - pl.base) >= 1) {
    const hi = pw.base > pl.base ? W : L, lo = hi === W ? L : W;
    const hs = pts(hi.ppg, f), hr = pts(hi.l3, f), ls = pts(lo.ppg, f), lr = pts(lo.l3, f);
    if (hs >= ls && hr >= lr) reasons.push(`${hi.name} scores more on his own: ${f1(hs)} per game this season and ${f1(hr)} over his last ${Math.min(RECENT, hi.g)}, vs ${f1(ls)} and ${f1(lr)}.`);
    else if (hr > lr) { reasons.push(`${hi.name} is hotter lately: ${f1(hr)} per game over his last ${Math.min(RECENT, hi.g)} vs ${f1(lr)}, even though ${lo.name}'s season average is higher (${f1(ls)} vs ${f1(hs)}).`); saidForm.add(hi); }
    else { reasons.push(`${hi.name} has the higher season average (${f1(hs)} vs ${f1(ls)}), though ${lo.name} has been better over the last ${RECENT} games (${f1(lr)} vs ${f1(hr)}).`); saidForm.add(lo); }
  }
  // Usage edge for pass catchers / backs.
  const useKey = p => p.pos === "RB" ? null : p.pos === "QB" ? null : "tgtShare";
  if (useKey(A) && useKey(B) && A.recent.tgtShare != null && B.recent.tgtShare != null && Math.abs(A.recent.tgtShare - B.recent.tgtShare) >= 0.05) {
    const hi = A.recent.tgtShare > B.recent.tgtShare ? A : B, lo = hi === A ? B : A;
    reasons.push(`${hi.name} is earning more of his offense's targets lately: ${pct(hi.recent.tgtShare)} vs ${pct(lo.recent.tgtShare)} over the last 3.`);
  }
  for (const p of [A, B]) {
    if (saidForm.has(p)) continue;
    const s = pts(p.ppg, f), r = pts(p.l3, f);
    if (p.g >= 4 && r >= s * 1.3 && r - s >= 3) reasons.push(`${p.name} is trending up: ${f1(r)} per game over his last 3.`);
    if (p.g >= 4 && r <= s * 0.7 && s - r >= 3) reasons.push(`${p.name} is trending down: ${f1(r)} per game over his last 3.`);
  }
  const ta = teamOf(A).implied, tb = teamOf(B).implied;
  if (ta != null && tb != null && Math.abs(ta - tb) >= 4) {
    const hi = ta > tb ? A : B, lo = hi === A ? B : A;
    reasons.push(`${hi.team} is projected to score more (${f1(teamOf(hi).implied)} vs ${f1(teamOf(lo).implied)} for ${lo.team}), which means more scoring chances.`);
  }
  for (const p of [A, B]) if (p.inj) reasons.push(`${p.name} is ${p.inj.status.toLowerCase()}${p.inj.injury ? ` (${p.inj.injury.toLowerCase()})` : ""}. Check his status before kickoff.`);
  if (W.inj && /doubtful/i.test(W.inj.status) && !(L.inj && /doubtful/i.test(L.inj.status))) {
    return { cls: "", call: `Start ${L.name}`, margin: `${W.name} projects higher but is doubtful to play.`, reasons, pa, pb, winner: L };
  }
  return {
    cls: toss ? "toss" : "", call: toss ? `Toss-up, lean ${W.name}` : `Start ${W.name}`, winner: W, reasons, pa, pb,
    margin: `${f1(pw.proj)} vs ${f1(pl.proj)} projected ${fl} points${toss ? ". Too close to call on numbers alone." : ` (+${f1(diff)})`}`,
  };
}

function renderSSResult() {
  const f = state.fmt, A = ss.a, B = ss.b;
  const ex = $("#ssExample"); if (ex) ex.hidden = !ss.example;
  const vEl = $("#verdict"), tb = $("#cmp tbody");
  if (!vEl) return;
  if (!A || !B) {
    vEl.className = "verdict none";
    vEl.innerHTML = `<p class="call">Pick two players</p><p class="margin">Type a name in each box. Any positions work, so you can settle a flex spot too.</p>`;
    tb.innerHTML = ""; return;
  }
  const v = verdictFor(A, B, f);
  vEl.className = "verdict " + v.cls;
  vEl.innerHTML = `<p class="call">${esc(v.call)}</p><p class="margin">${esc(v.margin)}</p>` + (v.reasons.length ? `<ul>${v.reasons.map(r => `<li>${esc(r)}</li>`).join("")}</ul>` : "");

  const P = [A, B], proj = [v.pa, v.pb], rows = [];
  const edgeIdx = (vals, lower) => {
    if (vals.some(x => x == null || Number.isNaN(x)) || vals[0] === vals[1]) return -1;
    return (lower ? vals[0] < vals[1] : vals[0] > vals[1]) ? 0 : 1;
  };
  const row = (label, cells, edge = -1, cls = "") => rows.push(`<tr${cls ? ` class="${cls}"` : ""}><th class="metric" scope="row">${label}</th>${
    cells.map((c, i) => i === edge ? c.replace(/^<td( class="([^"]*)")?/, (m, _a, k) => `<td class="${k ? k + " " : ""}edge"`) : c).join("")}</tr>`);
  const group = t => rows.push(`<tr class="group"><th colspan="3" scope="colgroup">${t}</th></tr>`);

  rows.push(`<tr class="who"><th class="metric" scope="row"></th>${P.map(p => `<td>${plink(p)}<span class="team-tag">${p.pos} · ${esc(p.team)}${p.depth ? ` · ${p.pos}${p.depth} on depth chart` : ""}</span></td>`).join("")}</tr>`);
  row("Projected points", P.map((p, i) => `<td>${unavailable(p) ? "—" : f1(proj[i].proj)}</td>`), v.winner ? P.indexOf(v.winner) : -1, "proj");

  group(`Week ${D.week} matchup`);
  row("Opponent", P.map(p => `<td>${p.bye ? "BYE" : `${p.away ? "@" : ""}${esc(p.opp)}<span class="sub2">${esc(kickLabel(p.kick, true))}</span>`}</td>`));
  row("Status", P.map(p => `<td>${injBadge(p) || `<span class="badge ok">No injury listed</span>`}${p.inj && p.inj.injury ? `<span class="sub2">${esc(p.inj.injury)}</span>` : ""}</td>`));
  const ranks = P.map(p => p.bye ? null : defFor(p).rank[f]);
  row("Matchup rank", P.map((p, i) => ranks[i] == null ? "<td>—</td>" :
    `<td class="scale" style="background:${rankColor(ranks[i])}">${ranks[i]} of 32<span class="sub2">${ranks[i] >= 25 ? "great" : ranks[i] >= 17 ? "good" : ranks[i] >= 9 ? "tough" : "very tough"} for ${p.pos}s</span></td>`), edgeIdx(ranks));
  row(`${esc(fmtLabel())} pts allowed / g`, P.map(p => p.bye ? "<td>—</td>" : `<td>${f1(defFor(p).fppg[f])}<span class="sub2">league avg ${f1(D.leagueAvg[p.pos][f])} to ${p.pos}s</span></td>`));
  const imp = P.map(p => p.bye ? null : teamOf(p).implied ?? null);
  row("Team projected points", P.map((p, i) => `<td>${imp[i] != null ? f1(imp[i]) : "—"}</td>`), edgeIdx(imp));
  const boosts = P.map((p, i) => p.bye ? null : (proj[i].factor - 1) * 100);
  row("Matchup adjustment", P.map((p, i) => boosts[i] == null ? "<td>—</td>" : `<td>${boosts[i] >= 0 ? "+" : "−"}${Math.abs(boosts[i]).toFixed(0)}%</td>`), edgeIdx(boosts));

  group("Production");
  const sp = P.map(p => pts(p.ppg, f)), l3 = P.map(p => pts(p.l3, f));
  row(`${esc(fmtLabel())} pts / game`, P.map((p, i) => `<td>${f1(sp[i])}<span class="sub2">${p.g} game${p.g === 1 ? "" : "s"}</span></td>`), edgeIdx(sp));
  row(`Last ${RECENT} games`, P.map((p, i) => `<td>${f1(l3[i])}</td>`), edgeIdx(l3));

  group("Usage (season · last 3)");
  const useRow = (label, key, fmt) => {
    const vals = P.map(p => p.season[key]);
    if (vals.every(x => !x)) return;
    row(label, P.map(p => `<td>${fmt(p.season[key])}<span class="sub2">last 3: ${fmt(p.recent[key])}</span></td>`), edgeIdx(vals));
  };
  useRow("Snap share", "snap", pct);
  if (A.pos !== "QB" || B.pos !== "QB") {
    useRow("Target share", "tgtShare", pct);
    useRow("Air yards share", "airShare", pct);
    useRow("Rush share", "rushShare", pct);
  }
  const rzVals = P.map(p => p.season.rzTgt + p.season.rzCar);
  row("Red-zone chances / g", P.map(p => `<td>${f1(p.season.rzTgt + p.season.rzCar)}<span class="sub2">last 3: ${f1(p.recent.rzTgt + p.recent.rzCar)}</span></td>`), edgeIdx(rzVals));
  const LBL = { att: "Pass attempts", pyd: "Pass yards", ptd: "Pass TDs", int: "Interceptions", car: "Carries", ryd: "Rush yards", rtd: "Rush TDs", tgt: "Targets", rec: "Catches", recyd: "Rec yards", rectd: "Rec TDs" };
  for (const k of Object.keys(LBL).filter(k => k in A.use || k in B.use)) {
    const vals = P.map(p => k in p.use ? p.use[k] : null);
    row(`${LBL[k]} / g`, P.map(p => k in p.use ? `<td>${f1(p.use[k])}<span class="sub2">last 3: ${f1(p.l3use[k])}</span></td>` : "<td>—</td>"),
      A.pos === B.pos ? edgeIdx(vals, k === "int") : -1);
  }
  tb.innerHTML = rows.join("");
}

// ------------------------------------------------------------------ MY TEAM
const SLOT_SETS = {
  standard: { label: "QB, 2 RB, 2 WR, TE, FLEX", slots: ["QB", "RB", "RB", "WR", "WR", "TE", "FLEX"] },
  wr3: { label: "QB, 2 RB, 3 WR, TE, FLEX", slots: ["QB", "RB", "RB", "WR", "WR", "WR", "TE", "FLEX"] },
  flex2: { label: "QB, 2 RB, 2 WR, TE, 2 FLEX", slots: ["QB", "RB", "RB", "WR", "WR", "TE", "FLEX", "FLEX"] },
  sf: { label: "Superflex: QB, 2 RB, 2 WR, TE, FLEX, SFLEX", slots: ["QB", "RB", "RB", "WR", "WR", "TE", "FLEX", "SFLEX"] },
};
const ELIGIBLE = { QB: ["QB"], RB: ["RB"], WR: ["WR"], TE: ["TE"], FLEX: ["RB", "WR", "TE"], SFLEX: ["QB", "RB", "WR", "TE"],
  WRRB: ["RB", "WR"], REC: ["WR", "TE"] };
const SLOT_TAG = { WRRB: "W/R", REC: "W/T", SFLEX: "SF" };
const SLOT_NAME = { FLEX: "FLEX", SFLEX: "Superflex", WRRB: "RB/WR flex", REC: "WR/TE flex" };
// A lineup format: one of SLOT_SETS, or "c:QB,RB,..." copied from a Sleeper league.
function slotSet(key) {
  if (SLOT_SETS[key]) return SLOT_SETS[key];
  if (typeof key === "string" && key.startsWith("c:")) {
    const slots = key.slice(2).split(",").filter(x => ELIGIBLE[x]);
    if (slots.length) {
      const n = {}; slots.forEach(x => { n[x] = (n[x] || 0) + 1; });
      return { label: Object.entries(n).map(([x, c]) => `${c > 1 ? c + " " : ""}${SLOT_NAME[x] || x}`).join(", "), slots, custom: true };
    }
  }
  return SLOT_SETS.standard;
}

function exampleRoster() {
  const pick = (pos, idxs) => { const l = D.players.filter(p => p.pos === pos && p.g >= 4 && !unavailable(p) && playedRecently(p)); return idxs.map(i => l[i]).filter(Boolean); };
  return [...pick("QB", [6]), ...pick("RB", [4, 13, 24]), ...pick("WR", [5, 14, 26]), ...pick("TE", [5]), ...pick("WR", [38]), ...pick("RB", [33])];
}
function roster() {
  // Signed in: the active saved team. Signed out: this browser's roster (or an example).
  if (signedIn() && account.loaded) {
    const t = activeTeam();
    return { ids: t ? t.player_ids.filter(id => byId.has(id)) : [], example: false, cloud: true, team: t };
  }
  const saved = store.get("tsm-roster", null);
  if (saved === null) return { ids: exampleRoster().map(p => p.id), example: true };
  return { ids: saved.filter(id => byId.has(id)), example: false };
}
async function setRosterIds(ids) {
  if (signedIn() && account.loaded) {
    let t = activeTeam();
    if (!t) { t = await createTeam("My Team", ids, "standard", true); if (t) toast("Team saved to your account"); return; }
    t.player_ids = ids; saveTeamSoon(t);
  } else store.set("tsm-roster", ids);
}
function addToRoster(p) {
  const r = roster();
  const ids = r.example ? [] : [...r.ids];
  if (!ids.includes(p.id)) ids.push(p.id);
  setRosterIds(ids);
  if (state.page === "my-team") render();
}
function removeFromRoster(id) {
  setRosterIds(roster().ids.filter(x => x !== id));
}
function optimize(players, slots) {
  const pool = players.map(p => ({ p, proj: project(p).proj })).sort((a, b) => b.proj - a.proj);
  const used = new Set(), lineup = [];
  // Fill fixed positions first, then flex slots from what's left (best available).
  const order = slots.map((s, i) => ({ s, i })).sort((a, b) => ELIGIBLE[a.s].length - ELIGIBLE[b.s].length);
  const filled = new Array(slots.length);
  for (const { s, i } of order) {
    const best = pool.find(x => !used.has(x.p.id) && ELIGIBLE[s].includes(x.p.pos) && !unavailable(x.p))
      || pool.find(x => !used.has(x.p.id) && ELIGIBLE[s].includes(x.p.pos));
    if (best) used.add(best.p.id);
    filled[i] = { slot: s, ...(best || {}) };
  }
  lineup.push(...filled);
  const bench = pool.filter(x => !used.has(x.p.id));
  return { lineup, bench };
}
function rosterRow(slot, x, removable) {
  if (!x || !x.p) return `<div class="slot empty-slot"><span class="slot-tag">${SLOT_TAG[slot] || slot}</span><span>Empty. Add a player to fill this spot.</span><span></span><span></span></div>`;
  const p = x.p, d = defFor(p), f = state.fmt;
  return `<div class="slot">
    <span class="slot-tag">${SLOT_TAG[slot] || slot}</span>
    <div class="pcell">${avatar(p)}<span class="meta"><span>${plink(p)} ${injBadge(p)}</span>
      <small class="pline">${p.pos} · ${teamLogo(p.team, "sm")}${esc(p.team)} ${p.bye ? "· BYE" : `${p.away ? "@" : "vs"} ${teamLogo(p.opp, "sm")}${esc(p.opp)} · ${esc(kickLabel(p.kick))}`}</small></span></div>
    <span>${d ? rankChip(d.rank[f], `Matchup rank vs ${p.pos}`) : ""}</span>
    <span style="display:flex;align-items:center;gap:6px"><span class="proj">${unavailable(p) ? "—" : f1(x.proj)}</span>${removable ? `<button type="button" class="x" data-action="rmroster" data-id="${esc(p.id)}" aria-label="Remove ${esc(p.name)}">×</button>` : ""}</span>
  </div>`;
}
function renderMyTeam() {
  const r = roster();
  const setKey = r.cloud ? (r.team ? r.team.lineup_format : "standard") : store.get("tsm-slots", "standard");
  const set = slotSet(setKey);
  const players = r.ids.map(id => byId.get(id)).filter(Boolean);
  const { lineup, bench } = optimize(players, set.slots);
  const total = lineup.reduce((s, x) => s + (x.p && !unavailable(x.p) ? x.proj : 0), 0);
  const warnings = lineup.filter(x => x.p && unavailable(x.p)).map(x => `${x.p.name} is ${unavailable(x.p)}, and you don't have another ${ELIGIBLE[x.slot].length > 1 ? "player who can fill " + (SLOT_NAME[x.slot] || x.slot) : x.slot} to replace him.`);

  $("#page").innerHTML = `
    ${offseason() ? offseasonNotice("This week's lineup") : ""}
    ${pageHead(offseason() ? `${D.season} season · final` : `Week ${D.week} · ${esc(fmtLabel())}`, r.cloud && r.team ? esc(r.team.name) : "My Team", r.cloud
      ? "Your roster is saved to your account. Here's this week's best lineup, ranked by matchup-adjusted projection."
      : "Add your roster and get this week's best lineup, ranked by matchup-adjusted projection.")}
    ${importBox("my-team")}
    ${r.cloud ? teamSwitcher() : sb ? `<div class="panel panel-pad save-cta"><span><strong>Save your team.</strong> <span class="muted">Right now it's only in this browser. Create a free account to keep it, add more teams and use it on any device.</span></span><span style="display:flex;gap:8px"><a class="btn small" href="#login">Log in</a><a class="btn small primary" href="#signup">Create account</a></span></div>` : ""}
    <div class="panel panel-pad addbar">
      <div class="field" style="flex:1 1 260px"><label for="mtAdd">Add a player</label><input id="mtAdd" type="search" list="playerList" placeholder="Type a name and pick from the list" autocomplete="off"></div>
      <button type="button" class="btn primary" data-action="addroster">Add</button>
      <div class="field"><label for="mtSlots">Lineup</label><select id="mtSlots">${set.custom ? `<option value="${esc(setKey)}" selected>League: ${esc(set.label)}</option>` : ""}${Object.entries(SLOT_SETS).map(([k, v]) => `<option value="${k}"${k === setKey ? " selected" : ""}>${esc(v.label)}</option>`).join("")}</select></div>
      ${players.length ? `<button type="button" class="btn" data-action="clearroster">Clear roster</button>` : ""}
    </div>
    ${r.example ? `<div class="panel panel-pad" style="display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap">
      <span><strong>This is an example roster.</strong> <span class="muted">Add your own players above, or keep this one to edit it.</span></span>
      <span style="display:flex;gap:8px"><button type="button" class="btn small" data-action="keepexample">Keep and edit</button><button type="button" class="btn small" data-action="clearroster">Start empty</button></span></div>` : ""}
    <section class="grid-2" style="align-items:start">
      <div class="section">
        <div class="section-head"><h2>Best lineup</h2><span class="muted">${players.length ? `${f1(total)} projected pts` : ""}</span></div>
        <div class="panel lineup">${lineup.map(x => rosterRow(x.slot, x, !r.example)).join("")}</div>
        ${warnings.map(w => `<p class="muted" style="margin:0;font-size:13px">⚠ ${esc(w)}</p>`).join("")}
      </div>
      <div class="section">
        <div class="section-head"><h2>Bench</h2><span class="muted">${bench.length} player${bench.length === 1 ? "" : "s"}</span></div>
        <div class="panel lineup">${bench.length ? bench.map(x => rosterRow("BN", x, !r.example)).join("") : `<p class="empty">Everyone on your roster is in the lineup.</p>`}</div>
      </div>
    </section>
    ${methodLink("lineup picks")}`;
  leagueAutoSync();
  if (!imp.returnChecked) { imp.returnChecked = true; yahooReturn(); }
}

// ------------------------------------------------------------------ PLAYERS
const PL_COLS = {
  default: [
    { key: "g", label: "G", get: p => p.g, fmt: v => v },
    { key: "ppg", label: "Pts/G", get: p => pts(p.ppg, state.fmt), fmt: f1 },
    { key: "l3", label: "Last 3", get: p => pts(p.l3, state.fmt), fmt: f1, trend: true },
    { key: "snap", label: "Snap %", get: p => p.season.snap, fmt: pct, bar: 1 },
    { key: "tgtShare", label: "Tgt %", get: p => p.season.tgtShare, fmt: pct, bar: 0.4 },
    { key: "airShare", label: "Air %", get: p => p.season.airShare, fmt: pct, bar: 0.5 },
    { key: "wopr", label: "WOPR", get: p => p.season.wopr, fmt: f2, bar: 1 },
    { key: "rushShare", label: "Rush %", get: p => p.season.rushShare, fmt: pct, bar: 1 },
    { key: "rz", label: "RZ opp/G", get: p => p.season.rzTgt + p.season.rzCar, fmt: f1 },
    { key: "tgt", label: "Tgt/G", get: p => p.use.tgt, fmt: f1 },
    { key: "car", label: "Car/G", get: p => p.use.car, fmt: f1 },
  ],
  QB: [
    { key: "g", label: "G", get: p => p.g, fmt: v => v },
    { key: "ppg", label: "Pts/G", get: p => pts(p.ppg, state.fmt), fmt: f1 },
    { key: "l3", label: "Last 3", get: p => pts(p.l3, state.fmt), fmt: f1, trend: true },
    { key: "snap", label: "Snap %", get: p => p.season.snap, fmt: pct, bar: 1 },
    { key: "att", label: "Att/G", get: p => p.use.att, fmt: f1 },
    { key: "pyd", label: "Pass Yd/G", get: p => p.use.pyd, fmt: f1 },
    { key: "ptd", label: "Pass TD/G", get: p => p.use.ptd, fmt: f2 },
    { key: "int", label: "INT/G", get: p => p.use.int, fmt: f2 },
    { key: "car", label: "Car/G", get: p => p.use.car, fmt: f1 },
    { key: "ryd", label: "Rush Yd/G", get: p => p.use.ryd, fmt: f1 },
    { key: "rz", label: "RZ car/G", get: p => p.season.rzCar, fmt: f1 },
  ],
};
function renderPlayers() {
  const pl = state.pl, f = state.fmt;
  const cols = PL_COLS[pl.pos === "QB" ? "QB" : "default"];
  const q = pl.q.trim().toLowerCase();
  let list = D.players.filter(p => (pl.pos === "ALL" || p.pos === pl.pos)
    && (!pl.team || p.team === pl.team) && (!q || p.name.toLowerCase().includes(q)));
  const get = key => {
    if (key === "name") return p => p.name;
    if (key === "next") return p => p.bye ? null : defFor(p).rank[f];
    const c = cols.find(c => c.key === key); return c ? c.get : p => pts(p.ppg, f);
  };
  const g = get(pl.sort.key);
  list = list.slice().sort((a, b) => cmp(g(a), g(b), pl.sort.dir));
  const shown = list.slice(0, pl.limit);
  const teams = Object.keys(D.teams).sort();
  const body = shown.map(p => {
    const d = defFor(p);
    return `<tr class="clickable" data-rowpid="${esc(p.id)}">
      <td class="sticky l"><div class="pcell">${avatar(p)}<span class="meta">${plink(p)}<small>${p.pos} · ${esc(p.team)} ${injBadge(p)}</small></span></div></td>
      ${cols.map(c => {
        const v = c.get(p);
        if (c.bar && v != null && (p.pos !== "QB" || c.key === "snap")) return `<td class="bar-cell"><span class="fill" style="width:${Math.min(100, v / c.bar * 100)}%"></span><span>${c.fmt(v)}</span></td>`;
        if (c.bar && p.pos === "QB" && c.key !== "snap") return `<td class="muted">—</td>`;
        if (c.trend) { const s = pts(p.ppg, f); const cls = v >= s * 1.2 && v - s >= 2 ? "trend-up" : v <= s * 0.8 && s - v >= 2 ? "trend-down" : ""; return `<td class="${cls}">${c.fmt(v)}</td>`; }
        return `<td>${c.fmt(v)}</td>`;
      }).join("")}
      <td>${d ? `${rankChip(d.rank[f], `${p.opp} rank vs ${p.pos}`)} <span class="team-tag">${p.away ? "@" : ""}${esc(p.opp)}</span>` : `<span class="badge">BYE</span>`}</td>
    </tr>`;
  }).join("");
  $("#page").innerHTML = `
    ${pageHead(`${D.season} season · through Week ${D.statsThrough}`, "Players", "Usage tells you who's getting the ball. Snap share, target share, air yards, WOPR and red-zone chances for every fantasy-relevant player.")}
    <div class="controls">
      <div class="seg" role="group" aria-label="Position">${["ALL", ...POS].map(p => `<button type="button" data-action="plpos" data-v="${p}" aria-pressed="${p === pl.pos}">${p === "ALL" ? "All" : p}</button>`).join("")}</div>
      <select id="plTeam" aria-label="Team"><option value="">All teams</option>${teams.map(t => `<option value="${t}"${t === pl.team ? " selected" : ""}>${esc(D.teams[t].name)}</option>`).join("")}</select>
      <input id="plSearch" type="search" placeholder="Find a player" aria-label="Find a player" value="${esc(pl.q)}">
    </div>
    <div class="table-box"><table>
      <thead><tr><th class="sticky l" scope="col">${sortBtn("name", "Player", pl.sort)}</th>${cols.map(c => `<th scope="col">${sortBtn(c.key, c.label, pl.sort)}</th>`).join("")}<th scope="col">${sortBtn("next", `Wk ${D.week}`, pl.sort)}</th></tr></thead>
      <tbody>${body || `<tr><td colspan="${cols.length + 2}" class="empty">No players match those filters.</td></tr>`}</tbody>
    </table></div>
    <div class="more">${list.length ? `Showing ${shown.length} of ${list.length} players` : ""}${list.length > shown.length ? ` <button type="button" class="btn small" data-action="plmore">Show ${Math.min(50, list.length - shown.length)} more</button><button type="button" class="btn small" data-action="plall">Show all</button>` : ""}</div>
    ${methodLink("usage stats")}`;
}

// ------------------------------------------------------------------ SCHEDULE (strength of schedule)
function renderSchedule() {
  if (offseason()) {
    $("#page").innerHTML = `${pageHead(`${D.season} season · final`, "Strength of Schedule", "Who each team's players face the rest of the way, by position.")}
      ${offseasonNotice("Strength of schedule")}
      <p class="muted">Want to know which defenses were soft this year? See the <a href="#qb">${D.season} defense rankings</a>.</p>`;
    return;
  }
  const pos = state.sos.pos, f = state.fmt;
  const weeks = [];
  for (let w = D.week; w <= 18; w++) weeks.push(w);
  const rows = Object.entries(D.teams).map(([abbr, t]) => {
    const byWeek = new Map(t.sched.map(([w, o, a]) => [w, { opp: o, away: a, rank: D.defenses[pos][o].rank[f] }]));
    const games = weeks.map(w => byWeek.get(w)).filter(Boolean);
    const avg = arr => arr.length ? arr.reduce((s, g) => s + g.rank, 0) / arr.length : null;
    const next4 = avg(t.sched.slice(0, 4).map(([w]) => byWeek.get(w)));
    const ros = avg(games);
    const po = avg(weeks.filter(w => PLAYOFF_WEEKS.has(w)).map(w => byWeek.get(w)).filter(Boolean));
    return { abbr, t, byWeek, next4, ros, po };
  });
  const s = state.sos.sort;
  const g = { team: r => r.abbr, next4: r => r.next4, ros: r => r.ros, po: r => r.po }[s.key] || (r => r.next4);
  rows.sort((a, b) => cmp(g(a), g(b), s.dir));
  const avgCell = v => v == null ? `<td>—</td>` : `<td class="scale" style="background:${rankColor(v)}"><b>${f1(v)}</b></td>`;
  const hasPO = weeks.some(w => PLAYOFF_WEEKS.has(w));
  $("#page").innerHTML = `
    ${pageHead(`Weeks ${D.week}–18 · ${esc(fmtLabel())}`, "Strength of Schedule", `Who each team's ${POS_NAME[pos]} face the rest of the way. Each cell is the opponent's rank in ${esc(fmtLabel())} points allowed to ${POS_NAME[pos]}: green is a soft matchup, red is a tough one.`)}
    <div class="controls"><div class="seg seg-lg" role="group" aria-label="Position">${POS.map(p => `<button type="button" data-action="sospos" data-v="${p}" aria-pressed="${p === pos}">${p}</button>`).join("")}</div></div>
    <div class="legend"><span>Tough</span><span class="bar" aria-hidden="true"></span><span>Soft</span><span>Averages are opponent rank, 1 to 32. Higher is easier.</span></div>
    <div class="table-box"><table class="sos">
      <thead><tr><th class="sticky l" scope="col">${sortBtn("team", "Team", s)}</th><th scope="col">${sortBtn("next4", "Next 4", s)}</th><th scope="col">${sortBtn("ros", "Rest of season", s)}</th>${hasPO ? `<th scope="col">${sortBtn("po", "Wk 15–17", s)}</th>` : ""}
        ${weeks.map(w => `<th scope="col" class="${PLAYOFF_WEEKS.has(w) ? "po" : ""}">Wk ${w}</th>`).join("")}</tr></thead>
      <tbody>${rows.map(r => `<tr><td class="sticky l"><span class="team-cell">${teamLogo(r.abbr)}<span><b>${esc(r.abbr)}</b> <span class="team-tag">${esc(r.t.name.split(" ").slice(-1)[0])}</span></span></span></td>
        ${avgCell(r.next4)}${avgCell(r.ros)}${hasPO ? avgCell(r.po) : ""}
        ${weeks.map(w => { const gm = r.byWeek.get(w); return gm ? `<td class="wk scale" style="background:${rankColor(gm.rank)}" title="${esc(D.teams[gm.opp].name)}: ${gm.rank} vs ${pos}"><span class="wk-cell">${teamLogo(gm.opp, "xs")}<span>${gm.away ? "@" : ""}${esc(gm.opp)}</span></span></td>` : `<td class="wk bye">BYE</td>`; }).join("")}</tr>`).join("")}</tbody>
    </table></div>
    ${methodLink("schedule ranks")}`;
}

// ------------------------------------------------------------------ TEAMS
function renderTeams() {
  const s = state.tm.sort;
  const rows = Object.entries(D.teams).map(([abbr, t]) => ({ abbr, ...t }));
  const g = k => r => k === "team" ? r.abbr : r[k];
  rows.sort((a, b) => cmp(g(s.key)(a), g(s.key)(b), s.dir));
  const cols = [
    { key: "implied", label: "Proj pts", fmt: f1, scale: true },
    { key: "spread", label: "Spread", fmt: v => v == null ? "—" : v > 0 ? "+" + v : v === 0 ? "PK" : String(v) },
    { key: "total", label: "O/U", fmt: v => v ?? "—" },
    { key: "ppg", label: "Pts/G", fmt: f1, scale: true },
    { key: "papg", label: "Allowed/G", fmt: f1, scale: true, invert: true },
    { key: "plays", label: "Plays/G", fmt: f1, scale: true },
    { key: "passRate", label: "Pass rate", fmt: pct, scale: true },
    { key: "neutralPass", label: "Neutral pass", fmt: pct, scale: true },
    { key: "proe", label: "PROE", fmt: v => v == null ? "—" : (v > 0 ? "+" : "") + f1(v) + "%", scale: true },
    { key: "rzPlays", label: "RZ plays/G", fmt: f1, scale: true },
  ];
  const st = {}; cols.filter(c => c.scale).forEach(c => { st[c.key] = stops(rows.map(r => r[c.key])); });
  const cell = (c, v) => {
    if (!c.scale || v == null) return `<td>${c.fmt(v)}</td>`;
    const [lo, mid, hi] = st[c.key];
    const col = c.invert ? scaleColor(hi + lo - v, lo, hi + lo - mid, hi, YELLOW) : scaleColor(v, lo, mid, hi, YELLOW);
    return `<td class="scale" style="background:${col}">${c.fmt(v)}</td>`;
  };
  $("#page").innerHTML = `
    ${pageHead(`Week ${D.week}`, "Team Tendencies", "Fantasy points follow volume. These are the offenses that run the most plays, throw the most, and are projected to score the most this week.")}
    <div class="table-box"><table>
      <thead><tr><th class="sticky l" scope="col">${sortBtn("team", "Team", s)}</th><th scope="col">Wk ${D.week}</th>${cols.map(c => `<th scope="col">${sortBtn(c.key, c.label, s)}</th>`).join("")}</tr></thead>
      <tbody>${rows.map(r => `<tr><td class="sticky l"><span class="team-cell">${teamLogo(r.abbr)}<span><b>${teamUrl(r.abbr) ? `<a href="${teamUrl(r.abbr)}">${esc(r.abbr)}</a>` : esc(r.abbr)}</b> <span class="team-tag">${esc(r.name)}</span></span></span></td>
        <td>${r.opp ? `<span class="opp-cell">${teamLogo(r.opp, "sm")}<span>${r.away ? "@" : "vs "}${esc(r.opp)}<span class="kick">${esc(kickLabel(r.kick))}</span></span></span>` : `<span class="badge">BYE</span>`}</td>
        ${cols.map(c => cell(c, r[c.key])).join("")}</tr>`).join("")}</tbody>
    </table></div>
    ${methodLink("team stats")}`;
}

// ------------------------------------------------------------------ PLAYER DRAWER
function openPlayer(id) {
  const p = byId.get(id); if (!p) return;
  const dlg = $("#playerDialog");
  dlg.dataset.player = id;
  fillPlayer(p);
  if (!dlg.open) { try { dlg.showModal(); } catch (e) { dlg.setAttribute("open", ""); } }
  dlg.scrollTop = 0;
  const c = dlg.querySelector(".pd-close"); if (c) c.focus();
}
function closePlayer() { const dlg = $("#playerDialog"); if (dlg.open) dlg.close(); delete dlg.dataset.player; }

function fillPlayer(p) {
  if (!p) return;
  const f = state.fmt, d = defFor(p), t = teamOf(p), pr = project(p);
  const keys = D.logKeys, idx = Object.fromEntries(keys.map((k, i) => [k, i]));
  const log = p.log;
  const ptsOf = g => f === "ppr" ? g[idx.pts] : f === "std" ? g[idx.ptsStd] : (g[idx.pts] + g[idx.ptsStd]) / 2;
  const onRoster = roster().ids.includes(p.id) && !roster().example;
  const tile = (k, v, s) => `<div class="tile"><span class="k">${k}</span><span class="v">${v}</span>${s ? `<span class="s">${s}</span>` : ""}</div>`;
  const u = (key, fmt) => tile(
    { snap: "Snap share", tgtShare: "Target share", airShare: "Air yards share", wopr: "WOPR", rushShare: "Rush share", rz: "Red-zone opp/G", gl: "Goal-line car/G", deep: "Deep targets/G" }[key],
    key === "rz" ? f1(p.season.rzTgt + p.season.rzCar) : key === "gl" ? f1(p.season.glCar) : key === "deep" ? f1(p.season.deepTgt) : fmt(p.season[key]),
    `last 3: ${key === "rz" ? f1(p.recent.rzTgt + p.recent.rzCar) : key === "gl" ? f1(p.recent.glCar) : key === "deep" ? f1(p.recent.deepTgt) : fmt(p.recent[key])}`);
  const usageKeys = p.pos === "QB" ? [["snap", pct], ["rushShare", pct], ["rz"]] :
    p.pos === "RB" ? [["snap", pct], ["rushShare", pct], ["tgtShare", pct], ["rz"], ["gl"], ["wopr", f2]] :
    [["snap", pct], ["tgtShare", pct], ["airShare", pct], ["wopr", f2], ["rz"], ["deep"]];

  // Chart: fantasy points (bars) and snap share (line) by week.
  const W = 520, H = 190, L = 34, R = 34, T = 12, B = 26;
  const weeks = log.map(g => g[idx.wk]);
  const maxPts = Math.max(10, ...log.map(ptsOf));
  const yMax = Math.ceil(maxPts / 10) * 10;
  const n = Math.max(1, log.length), slot = (W - L - R) / n, bw = Math.min(30, slot * 0.6);
  const x = i => L + slot * i + slot / 2, y = v => T + (H - T - B) * (1 - v / yMax), ys = v => T + (H - T - B) * (1 - v);
  const ticks = [0, yMax / 2, yMax];
  const snapPts = log.map((g, i) => g[idx.snap] != null ? [x(i), ys(g[idx.snap])] : null).filter(Boolean);
  const svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Fantasy points and snap share by week">
    ${ticks.map(v => `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="ax" x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join("")}
    ${[0, .5, 1].map(v => `<text class="ax" x="${W - R + 6}" y="${ys(v) + 4}">${v * 100}%</text>`).join("")}
    ${log.map((g, i) => { const v = ptsOf(g); return `<rect class="barp" x="${x(i) - bw / 2}" y="${y(v)}" width="${bw}" height="${Math.max(0, y(0) - y(v))}" rx="3"><title>Week ${g[idx.wk]}: ${f1(v)} pts</title></rect>`; }).join("")}
    ${snapPts.length > 1 ? `<polyline class="snapline" points="${snapPts.map(q => q.join(",")).join(" ")}"/>` : ""}
    ${snapPts.map(q => `<circle class="snapdot" cx="${q[0]}" cy="${q[1]}" r="3.5"/>`).join("")}
    ${weeks.map((w, i) => `<text class="ax" x="${x(i)}" y="${H - 8}" text-anchor="middle">${w}</text>`).join("")}
  </svg>`;

  const logHead = p.pos === "QB"
    ? ["Wk", "Opp", "Snap", "Att", "Pass Yd", "TD", "INT", "Car", "Rush Yd", "Pts"]
    : ["Wk", "Opp", "Snap", "Tgt", "Rec", "Rec Yd", "Car", "Rush Yd", "TD", "RZ", "Pts"];
  const logRows = log.slice().reverse().map(g => p.pos === "QB"
    ? [g[idx.wk], g[idx.opp], pct(g[idx.snap]), g[idx.att], g[idx.pyd], g[idx.ptd], g[idx.int], g[idx.car], g[idx.ryd], f1(ptsOf(g))]
    : [g[idx.wk], g[idx.opp], pct(g[idx.snap]), g[idx.tgt], g[idx.rec], g[idx.recyd], g[idx.car], g[idx.ryd], g[idx.td], g[idx.rz], f1(ptsOf(g))]);

  $("#pdBody").innerHTML = `
    <div class="pd-head">
      <span class="avatar">${esc(initials(p.name))}${p.img ? `<img src="${esc(p.img)}" alt="" referrerpolicy="no-referrer">` : ""}</span>
      <div><h2 id="pdName">${esc(p.name)}</h2><div class="muted" style="font-weight:600">${p.pos} · ${esc((D.teams[p.team] || {}).name || p.team)}${p.depth ? ` · ${p.pos}${p.depth} on depth chart` : ""} ${injBadge(p)}</div></div>
      <button type="button" class="pd-close" data-action="close" aria-label="Close">×</button>
    </div>
    <div class="section">
      <h3>Week ${D.week}</h3>
      <div class="pd-week">
        ${tile("Opponent", p.bye ? (offseason() ? "—" : "BYE") : `${p.away ? "@" : ""}${esc(p.opp)}`, p.bye ? "" : esc(kickLabel(p.kick, true)))}
        ${tile("Matchup", d ? `${d.rank[f]}<span style="font-size:14px"> /32</span>` : "—", d ? `${f1(d.fppg[f])} pts allowed/g` : offseason() ? "Season over" : "")}
        ${tile("Team proj", t.implied != null && !p.bye ? f1(t.implied) : "—", t.total != null && !p.bye ? `O/U ${t.total}` : "")}
        ${tile("Projection", unavailable(p) ? "—" : f1(pr.proj), `${esc(fmtLabel())} pts`)}
      </div>
    </div>
    <div class="section">
      <h3>Usage</h3>
      <div class="usage-grid">${usageKeys.map(([k, fm]) => u(k, fm)).join("")}</div>
    </div>
    <div class="section chart">
      <div class="section-head"><h3>Game by game</h3><span class="chart-legend"><span><i style="background:var(--bar)"></i>${esc(fmtLabel())} pts</span><span><i style="background:var(--ink);height:3px;vertical-align:3px"></i>Snap share</span></span></div>
      <div class="panel panel-pad" style="padding:10px">${log.length ? svg : `<p class="empty">No games yet.</p>`}</div>
    </div>
    <div class="table-box"><table class="log">
      <thead><tr>${logHead.map(h => `<th scope="col">${h}</th>`).join("")}</tr></thead>
      <tbody>${logRows.map(r => `<tr>${r.map(c => `<td>${esc(c ?? "—")}</td>`).join("")}</tr>`).join("")}</tbody>
    </table></div>
    <div class="pd-actions">
      <button type="button" class="btn primary" data-action="compare" data-id="${esc(p.id)}">Compare in Start / Sit</button>
      <button type="button" class="btn" data-action="roster" data-id="${esc(p.id)}">${onRoster ? "Remove from My Team" : "Add to My Team"}</button>
      <button type="button" class="btn" data-action="watch" data-id="${esc(p.id)}">${account.watch.has(p.id) ? "★ Watching" : "☆ Watch"}</button>
      ${playerUrl(p) ? `<a class="btn" href="${playerUrl(p)}">Full player page →</a>` : ""}
    </div>
    <p class="muted" style="margin:0;font-size:12px">Season: ${f1(pts(p.ppg, f))} ${esc(fmtLabel())} pts/g over ${p.g} games, ${f1(pts(p.l3, f))} over the last ${Math.min(RECENT, p.g)}.</p>`;
}

// ================================================================== PLAYER MODEL
// Shared per-format numbers: floor/ceiling, boom/bust, TD share, positional rank.
const STARTERS = { QB: 12, RB: 24, WR: 24, TE: 12 };
const FANTASY_END = 17;               // last week of a typical fantasy season
function percentile(arr, q) {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b), i = (s.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i);
  return s[lo] + (s[hi] - s[lo]) * (i - lo);
}
const modelCache = new Map();
function playerModel(f = state.fmt) {
  if (modelCache.has(f)) return modelCache.get(f);
  const idx = Object.fromEntries(D.logKeys.map((k, i) => [k, i]));
  const gamePts = g => f === "ppr" ? g[idx.pts] : f === "std" ? g[idx.ptsStd] : (g[idx.pts] + g[idx.ptsStd]) / 2;
  // Boom = 80th percentile of weekly scores by starter-level players at the position; bust = 25th.
  const lines = {};
  for (const pos of POS) {
    const starters = D.players.filter(p => p.pos === pos).sort((a, b) => pts(b.ppg, f) - pts(a.ppg, f)).slice(0, STARTERS[pos]);
    const all = starters.flatMap(p => p.log.map(gamePts));
    lines[pos] = { boom: percentile(all, 0.8), bust: percentile(all, 0.25) };
  }
  const rows = D.players.map(p => {
    const weekly = p.log.map(gamePts), n = weekly.length || 1, L = lines[p.pos];
    const tdPts = p.log.reduce((s, g) => s + g[idx.td] * 6 + g[idx.ptd] * 4, 0);
    const tot = weekly.reduce((a, b) => a + b, 0);
    return {
      p, weekly, season: pts(p.ppg, f), recent: pts(p.l3, f),
      boom: weekly.filter(v => v >= L.boom).length / n, bust: weekly.filter(v => v <= L.bust).length / n,
      tdShare: tot > 0 ? tdPts / tot : 0,
      oppShare: p.pos === "RB" ? p.season.rushShare : p.pos === "QB" ? null : p.season.tgtShare,
      oppShareL3: p.pos === "RB" ? p.recent.rushShare : p.pos === "QB" ? null : p.recent.tgtShare,
    };
  });
  for (const pos of POS) {
    rows.filter(r => r.p.pos === pos).sort((a, b) => b.season - a.season).forEach((r, i) => { r.posRank = i + 1; });
  }
  const out = { rows, byId: new Map(rows.map(r => [r.p.id, r])), lines };
  modelCache.set(f, out);
  return out;
}

// ================================================================== TRADE ANALYZER
// Rest-of-season value: the player's scoring rate (60% season, 40% last 3) for each remaining game
// through Week 17, each game adjusted for that opponent (effect halved, capped at ±20%), minus games
// he's expected to miss. A side's trade value weights its best player fully and extra pieces less,
// because one great player is worth more than two decent ones who need lineup spots.
const DEPTH_WEIGHTS = [1, 0.75, 0.6, 0.5, 0.4, 0.35];
// Replacement level (best player left on waivers) comes from replRank(), which follows the user's league settings.
const replCache = new Map();
function replacementPpg(pos, f) {
  const key = pos + f + JSON.stringify(leagueSettings());
  if (!replCache.has(key)) {
    const list = D.players.filter(p => p.pos === pos && p.g >= 4).map(p => pts(p.ppg, f)).sort((a, b) => b - a);
    replCache.set(key, list[Math.min(list.length - 1, replRank(pos) - 1)] || 0);
  }
  return replCache.get(key);
}

function rosValue(p, f = state.fmt) {
  const m = playerModel(f).byId.get(p.id);
  const base = p.g >= 3 ? 0.6 * m.season + 0.4 * m.recent : m.season;
  const t = D.teams[p.team] || { sched: [] };
  const avg = D.leagueAvg[p.pos][f];
  // Off-season: value a full 17-game season at his scoring rate (useful for keeper and dynasty trades).
  const games = offseason() ? Array.from({ length: 17 }, (_, i) => ({ w: i + 1, o: null, a: 0, rank: null, factor: 1 })) : t.sched.filter(([w]) => w <= FANTASY_END).map(([w, o, a]) => {
    const d = D.defenses[p.pos][o];
    const factor = Math.min(1.2, Math.max(0.8, 1 + 0.5 * (d.fppg[f] / avg - 1)));
    return { w, o, a, rank: d.rank[f], factor };
  });
  // Availability: out this week = lose this game; doubtful = half; a player who has missed 2+ straight
  // games (often a longer injury) loses another week.
  let avail = games.map(() => 1);
  if (games[0] && games[0].w === D.week) {
    if (injOut(p) || inactive(p)) avail[0] = 0;
    else if (p.inj && /doubtful/i.test(p.inj.status)) avail[0] = 0.5;
  }
  if ((p.missed || 0) >= 2) { const i = avail.findIndex(v => v > 0); if (i >= 0) avail[i] = 0; }
  const perGame = games.map((g, i) => base * g.factor * avail[i]);
  const total = perGame.reduce((a, b) => a + b, 0);
  // Trade value: points above a waiver-level replacement, plus a little for depth.
  const repl = replacementPpg(p.pos, f);
  const vorp = games.reduce((s, g, i) => s + (base * g.factor - repl) * avail[i], 0);
  const trade = Math.max(0, vorp) + 0.15 * total;
  const playoff = games.reduce((s, g, i) => s + (PLAYOFF_WEEKS.has(g.w) ? perGame[i] : 0), 0);
  const po = games.filter(g => PLAYOFF_WEEKS.has(g.w));
  const avgRank = arr => arr.length && arr.every(g => g.rank != null) ? arr.reduce((s, g) => s + g.rank, 0) / arr.length : null;
  const played = avail.filter(v => v > 0).length;
  return {
    base, total, playoff, games, played, repl, vorp, trade,
    perGame: played ? total / avail.reduce((a, b) => a + b, 0) : 0,
    next4: avgRank(games.slice(0, 4)), ros: avgRank(games), poRank: avgRank(po), poGames: po.length,
  };
}

// Form over the last 3 games.
function formOf(m) {
  if (m.p.g < 4) return { k: "new", label: "Small sample", cls: "mid" };
  const d = m.recent - m.season;
  if (m.recent >= m.season * 1.2 && d >= 3) return { k: "hot", label: "Hot", cls: "hot" };
  if (m.recent <= m.season * 0.8 && -d >= 3) return { k: "cold", label: "Cold", cls: "cold" };
  return { k: "steady", label: "Steady", cls: "mid" };
}
// Market timing: is his trade value inflated (sell high) or depressed (buy low) right now?
function timingOf(m, v) {
  const form = formOf(m), why = [];
  const shareUp = m.oppShare != null && m.oppShareL3 != null && m.oppShareL3 - m.oppShare >= 0.04;
  const shareDown = m.oppShare != null && m.oppShareL3 != null && m.oppShare - m.oppShareL3 >= 0.04;
  let sell = 0, buy = 0;
  if (form.k === "hot") { sell += 1; why.push(`scoring ${f1(m.recent)} over his last 3 vs ${f1(m.season)} on the season`); }
  if (form.k === "cold") { buy += 1; why.push(`scoring just ${f1(m.recent)} over his last 3 vs ${f1(m.season)} on the season`); }
  if (m.tdShare >= 0.38 && m.season >= 8) { sell += 1; why.push(`${pct(m.tdShare)} of his points come from touchdowns, which tend to even out`); }
  if (shareDown) { sell += 1; why.push(`his ${m.p.pos === "RB" ? "rush" : "target"} share is slipping (${pct(m.oppShare)} → ${pct(m.oppShareL3)})`); }
  if (shareUp) { buy += 1; why.push(`his ${m.p.pos === "RB" ? "rush" : "target"} share is climbing (${pct(m.oppShare)} → ${pct(m.oppShareL3)})`); }
  if (v.next4 != null && v.next4 <= 11) { sell += 1; why.push(`a tough stretch is coming (next 4 opponents average rank ${f1(v.next4)})`); }
  if (v.next4 != null && v.next4 >= 22) { buy += 1; why.push(`a soft stretch is coming (next 4 opponents average rank ${f1(v.next4)})`); }
  if (form.k === "cold" && !shareDown && (m.oppShareL3 ?? 1) > 0) { buy += 0.5; }
  const k = sell - buy >= 1 ? "sell" : buy - sell >= 1 ? "buy" : "hold";
  return { k, why };
}
function timingLabel(k, side) {
  // Read from the user's point of view: trading him away (give) or acquiring him (get).
  if (side === "give") return k === "sell" ? ["Good time to sell", "good"] : k === "buy" ? ["Selling low", "bad"] : ["Fair time to deal", "mid"];
  return k === "buy" ? ["Good time to buy", "good"] : k === "sell" ? ["Buying at his peak", "bad"] : ["Fair price", "mid"];
}

function tradeState() {
  const saved = store.get("tsm-trade", null);
  const clean = ids => (ids || []).filter(id => byId.has(id));
  if (saved) return { give: clean(saved.give), get: clean(saved.get), example: false };
  // Example: a hot pass catcher for a cold running back of similar value.
  const m = playerModel();
  const pool = m.rows.filter(r => r.p.g >= 5 && !unavailable(r.p) && playedRecently(r.p) && r.season >= 11 && r.season <= 19);
  const hots = pool.filter(r => r.p.pos !== "QB" && formOf(r).k === "hot");
  const colds = pool.filter(r => r.p.pos !== "QB" && formOf(r).k === "cold");
  let best = null;
  for (const h of hots) for (const c of colds) {
    const gap = Math.abs(rosValue(h.p).trade - rosValue(c.p).trade) / Math.max(1, rosValue(h.p).trade);
    if (!best || gap < best.gap) best = { h, c, gap };
  }
  if (best) return { give: [best.h.p.id], get: [best.c.p.id], example: true };
  const top = pool.slice(0, 2);
  return { give: top[0] ? [top[0].p.id] : [], get: top[1] ? [top[1].p.id] : [], example: true };
}
function tradeAdd(side, p) {
  const t = tradeState();
  const next = t.example ? { give: [], get: [] } : { give: t.give, get: t.get };
  next.give = next.give.filter(id => id !== p.id); next.get = next.get.filter(id => id !== p.id);
  next[side].push(p.id);
  store.set("tsm-trade", next);
  render();
  const el = document.getElementById(side === "give" ? "tradeGive" : "tradeGet");
  if (el) { el.value = ""; el.focus(); }
}
function tradeRemove(side, id) {
  const t = tradeState();
  store.set("tsm-trade", { give: t.give.filter(x => side !== "give" || x !== id), get: t.get.filter(x => side !== "get" || x !== id) });
  render();
}
function sideValue(players) {
  const vs = players.map(p => rosValue(p));
  const vals = vs.map(v => v.trade).sort((a, b) => b - a);
  return { raw: vs.reduce((a, v) => a + v.total, 0), weighted: vals.reduce((s, v, i) => s + v * (DEPTH_WEIGHTS[i] ?? 0.3), 0) };
}

function renderTrade() {
  const t = tradeState(), f = state.fmt, m = playerModel(f);
  const give = t.give.map(id => byId.get(id)), get = t.get.map(id => byId.get(id));
  const all = [...give.map(p => ({ p, side: "give" })), ...get.map(p => ({ p, side: "get" }))];
  const info = new Map(all.map(({ p }) => { const v = rosValue(p, f), mm = m.byId.get(p.id); return [p.id, { v, m: mm, form: formOf(mm), timing: timingOf(mm, v) }]; }));
  const rosterIds = roster().example ? [] : roster().ids;
  const weeksLeft = offseason() ? 17 : Math.max(0, FANTASY_END - D.week + 1);

  const sideList = (side, list) => `
    <div class="panel trade-side ${side}">
      <div class="trade-side-head"><h2>${side === "give" ? "You give" : "You get"}</h2><span class="muted">${list.length} player${list.length === 1 ? "" : "s"}</span></div>
      <div class="trade-list">${list.map(p => { const i = info.get(p.id); return `<div class="trade-row">
        ${avatar(p)}<div class="meta">${plink(p)} ${injBadge(p)}<small class="pline">${p.pos} · ${teamLogo(p.team, "sm")}${esc(p.team)}</small></div>
        <div class="trade-row-val"><b>${f1(i.v.trade)}</b><small>value · ${f1(i.v.total)} pts</small></div>
        <button type="button" class="x" data-action="trm" data-side="${side}" data-id="${esc(p.id)}" aria-label="Remove ${esc(p.name)}">×</button></div>`; }).join("") || `<p class="empty" style="padding:18px">Add the players you'd ${side === "give" ? "send away" : "receive"}.</p>`}</div>
      <div class="field"><label for="${side === "give" ? "tradeGive" : "tradeGet"}">Add a player</label>
        <input id="${side === "give" ? "tradeGive" : "tradeGet"}" type="search" list="playerList" placeholder="Type a name and pick from the list" autocomplete="off"></div>
      ${side === "get" ? partnerChips(t) : ""}
      ${side === "give" && rosterIds.length ? `<div class="roster-chips"><span class="muted">From My Team:</span>${rosterIds.map(id => byId.get(id)).filter(p => p && !t.give.includes(p.id)).slice(0, 14).map(p => `<button type="button" class="chip" data-action="tadd" data-side="give" data-id="${esc(p.id)}">${esc(lastName(p.name))} <small>${p.pos}</small></button>`).join("")}</div>` : ""}
    </div>`;

  // Verdict.
  let verdictHtml = "";
  if (give.length && get.length) {
    const G = sideValue(give), R = sideValue(get);
    const diff = R.weighted - G.weighted, big = Math.max(G.weighted, R.weighted) || 1, pctDiff = diff / big;
    const [call, cls] = pctDiff >= 0.15 ? ["You win this trade", "win"] : pctDiff >= 0.05 ? ["Slight edge to you", "win"] :
      pctDiff > -0.05 ? ["Fair trade", "even"] : pctDiff > -0.15 ? ["Slight edge to them", "lose"] : ["You lose this trade", "lose"];
    const giveShare = G.weighted / ((G.weighted + R.weighted) || 1) * 100;
    const poG = give.reduce((s, p) => s + info.get(p.id).v.playoff, 0), poR = get.reduce((s, p) => s + info.get(p.id).v.playoff, 0);
    const reasons = [];
    reasons.push(offseason()
      ? `Over a full 17-game season at their ${D.season} scoring rates, you get ${f1(R.raw)} projected points and give up ${f1(G.raw)}.`
      : `Rest of season (Weeks ${D.week}–${FANTASY_END}), you get ${f1(R.raw)} projected points and give up ${f1(G.raw)}.`);
    const best = all.map(x => ({ ...x, v: info.get(x.p.id).v })).sort((a, b) => b.v.perGame - a.v.perGame)[0];
    if (best) reasons.push(`The best player in the deal is ${best.p.name} (${f1(best.v.perGame)} projected pts/game), and ${best.side === "get" ? "you'd get him" : "you'd be giving him up"}.`);
    if (give.length !== get.length) {
      const more = give.length > get.length ? "give" : "get";
      reasons.push(more === "give"
        ? `You're consolidating ${give.length}-for-${get.length}. That opens ${give.length - get.length} roster spot${give.length - get.length > 1 ? "s" : ""}, and extra pieces count for less here since only so many can start.`
        : `You're taking on ${get.length - give.length} extra player${get.length - give.length > 1 ? "s" : ""}. Depth helps with byes and injuries, but make sure you have the roster spots.`);
    }
    if (weeksLeft >= 3 && Math.abs(poR - poG) >= 3) reasons.push(`Fantasy playoffs (Weeks 15–17): ${poR > poG ? "you come out ahead" : "you come out behind"}, ${f1(poR)} vs ${f1(poG)} projected points.`);
    for (const { p, side } of all) {
      const i = info.get(p.id), [lab] = timingLabel(i.timing.k, side);
      if (i.timing.k !== "hold" && i.timing.why.length) reasons.push(`${p.name}: ${lab.toLowerCase()}, ${i.timing.why[0]}.`);
      if (p.inj || (p.missed || 0) >= 2) reasons.push(`${p.name} ${p.inj ? `is ${p.inj.status.toLowerCase()}${p.inj.injury ? ` (${p.inj.injury.toLowerCase()})` : ""}` : `has missed his team's last ${p.missed} games`}, which lowers his value.`);
    }
    // Balance suggestions: players who'd roughly even the weighted values if added to the short side.
    let balance = "";
    if (Math.abs(pctDiff) >= 0.05) {
      const shortSide = diff < 0 ? "get" : "give";           // side that needs more value
      const n = (shortSide === "get" ? get : give).length;
      const w = DEPTH_WEIGHTS[n] ?? 0.3, need = Math.abs(diff) / w;
      const inTrade = new Set([...t.give, ...t.get]);
      const cands = D.players.filter(p => !inTrade.has(p.id) && !unavailable(p) && playedRecently(p) && p.g >= 3)
        .map(p => ({ p, v: rosValue(p, f).trade })).filter(x => x.v >= need * 0.7 && x.v <= need * 1.3)
        .sort((a, b) => Math.abs(a.v - need) - Math.abs(b.v - need)).slice(0, 5);
      if (cands.length) balance = `<div class="balance"><span class="muted">${shortSide === "get" ? "To even it out, ask them to add one of:" : "To make it fair for them, you could add one of:"}</span>
        ${cands.map(c => `<button type="button" class="chip" data-action="tadd" data-side="${shortSide}" data-id="${esc(c.p.id)}" title="Add to ${shortSide === "get" ? "You get" : "You give"}">${esc(c.p.name)} <small>${c.p.pos} · value ${f1(c.v)}</small></button>`).join("")}</div>`;
    }
    verdictHtml = `<section class="panel trade-verdict ${cls}">
      <div class="tv-top"><div><div class="eyebrow">Verdict · ${esc(fmtLabel())}</div><p class="tv-call">${call}</p>
        <p class="tv-sub">Trade value ${f1(R.weighted)} for you vs ${f1(G.weighted)} for them (${pctDiff >= 0 ? "+" : "−"}${Math.abs(pctDiff * 100).toFixed(0)}%)</p></div>
        <div class="tv-actions"><button type="button" class="btn small primary" data-action="tradeSave">${signedIn() ? "Save trade" : "Log in to save"}</button><button type="button" class="btn small" data-action="tswap">Swap sides</button><button type="button" class="btn small" data-action="tclear">Clear</button></div></div>
      <div class="meter" role="img" aria-label="Trade value: you give ${f1(G.weighted)}, you get ${f1(R.weighted)}">
        <span class="meter-give" style="width:${giveShare}%"><b>You give ${f1(G.weighted)}</b></span><span class="meter-get"><b>You get ${f1(R.weighted)}</b></span>
        <i class="meter-mid"></i></div>
      <ul class="tv-reasons">${reasons.map(r => `<li>${esc(r)}</li>`).join("")}</ul>
      ${balance}
    </section>`;
  } else {
    verdictHtml = `<section class="panel trade-verdict none"><p class="tv-call">Add players to both sides</p><p class="tv-sub">Put who you'd send away under You give and who you'd receive under You get. Any positions, any number of players.</p></section>`;
  }

  // Player cards.
  const card = ({ p, side }) => {
    const { v, m: mm, form, timing } = info.get(p.id);
    const [tl, tcls] = timingLabel(timing.k, side);
    const bars = mm.weekly.slice(-8), bmax = Math.max(10, ...bars), L = m.lines[p.pos];
    const spark = `<svg viewBox="0 0 160 44" class="spark" aria-label="Last ${bars.length} games">${bars.map((x, i) =>
      `<rect x="${i * 20 + 2}" y="${42 - x / bmax * 38}" width="14" height="${Math.max(1, x / bmax * 38)}" rx="2" fill="${x >= L.boom ? "#57bb8a" : x <= L.bust ? "#e67c73" : "var(--bar)"}"><title>${f1(x)} pts</title></rect>`).join("")}</svg>`;
    const use = (label, s, r, fmt) => s == null && r == null ? "" : `<div class="kv"><span>${label}</span><b>${fmt(s)}</b><span class="${r > s * 1.08 ? "trend-up" : r < s * 0.92 ? "trend-down" : "muted"}">${fmt(r)}</span></div>`;
    const chip = g => `<span class="sched-chip" style="background:${rankColor(g.rank)}" title="Week ${g.w}: ${esc(D.teams[g.o].name)}, rank ${g.rank} vs ${p.pos}s"><small>Wk ${g.w}</small><b>${g.a ? "@" : ""}${esc(g.o)}</b></span>`;
    const next4 = v.games.slice(0, 4), po = v.games.filter(g => PLAYOFF_WEEKS.has(g.w));
    return `<article class="panel tcard ${side}">
      <div class="tcard-side">${side === "give" ? "You give" : "You get"}</div>
      <div class="report-head">
        <span class="avatar big">${esc(initials(p.name))}${p.img ? `<img src="${esc(p.img)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}</span>
        <div><h3 class="tcard-name">${plink(p)}</h3><div class="pline muted">${p.pos}${mm.posRank} · ${teamLogo(p.team, "sm")}${esc((D.teams[p.team] || {}).name || p.team)} ${injBadge(p)}</div></div>
      </div>
      <div class="tcard-tags"><span class="tag ${tcls}">${tl}</span><span class="tag ${form.cls}">${form.label}</span>${(p.missed || 0) >= 2 ? `<span class="tag bad">Missed last ${p.missed}</span>` : ""}</div>
      ${timing.why.length ? `<p class="tcard-why">${esc(timing.why.slice(0, 2).join("; "))}.</p>` : ""}
      <div class="tcard-nums">
        <div><span class="k">ROS proj</span><span class="v">${f1(v.perGame)}</span><small>pts/g · ${v.played} games</small></div>
        <div><span class="k">Trade value</span><span class="v">${f1(v.trade)}</span><small>${f1(v.total)} ROS pts</small></div>
        <div><span class="k">Playoffs</span><span class="v">${f1(v.playoff)}</span><small>Wk 15–17</small></div>
      </div>
      <div class="tcard-form">
        ${spark}
        <div><div class="kv tight"><span>Season</span><b>${f1(mm.season)}</b></div><div class="kv tight"><span>Last 3</span><b class="${form.k === "hot" ? "trend-up" : form.k === "cold" ? "trend-down" : ""}">${f1(mm.recent)}</b></div>
          <div class="kv tight"><span>Boom / bust</span><b>${pct(mm.boom)} / ${pct(mm.bust)}</b></div></div>
      </div>
      <h4>Usage <span class="muted">season → last 3</span></h4>
      <div class="report-use">
        ${use("Snap share", p.season.snap, p.recent.snap, pct)}
        ${p.pos !== "QB" ? use("Target share", p.season.tgtShare, p.recent.tgtShare, pct) : ""}
        ${p.pos === "WR" || p.pos === "TE" ? use("Air yards share", p.season.airShare, p.recent.airShare, pct) : ""}
        ${p.pos === "RB" || p.pos === "QB" ? use("Rush share", p.season.rushShare, p.recent.rushShare, pct) : ""}
        ${use("Red-zone chances/g", p.season.rzTgt + p.season.rzCar, p.recent.rzTgt + p.recent.rzCar, f1)}
        <div class="kv"><span>Points from TDs</span><b>${pct(mm.tdShare)}</b><span class="muted">${mm.tdShare >= 0.38 ? "TD-dependent" : ""}</span></div>
      </div>
      ${offseason() ? `<h4>Schedule</h4><p class="muted" style="margin:0;font-size:13px">Strength of schedule appears once ${esc(nextSeasonText())} is under way. Values above assume a full 17-game season.</p>` : `      <h4>Schedule <span class="muted">opponent rank vs ${p.pos}s, 32 = softest</span></h4>
      <div class="sched-row"><span class="sched-label">Next 4 <b>${v.next4 != null ? f1(v.next4) : "—"}</b></span><div class="report-sched">${next4.map(chip).join("") || `<span class="muted">No games left</span>`}</div></div>
      ${po.length ? `<div class="sched-row"><span class="sched-label">Playoffs <b>${f1(v.poRank)}</b></span><div class="report-sched">${po.map(chip).join("")}</div></div>` : ""}
      <div class="sched-row"><span class="sched-label">Rest of season <b>${v.ros != null ? f1(v.ros) : "—"}</b></span><span class="muted" style="font-size:12px">${v.games.length} games through Week ${FANTASY_END}</span></div>`}
    </article>`;
  };

  // Head-to-head table.
  let h2h = "";
  if (all.length >= 2) {
    const metrics = [
      ["Trade value", x => x.v.trade, f1, 1], ["ROS pts/game", x => x.v.perGame, f1, 1], ["ROS total", x => x.v.total, f1, 1], ["Playoff pts (Wk 15–17)", x => x.v.playoff, f1, 1],
      ["Season pts/game", x => x.m.season, f1, 1], ["Last 3 games", x => x.m.recent, f1, 1],
      ["Position rank", x => x.m.posRank, (v, x) => `${x.p.pos}${v}`, -1],
      ["Next 4 schedule", x => x.v.next4, f1, 1], ["Playoff schedule", x => x.v.poRank, f1, 1], ["Rest-of-season schedule", x => x.v.ros, f1, 1],
      ["Snap share", x => x.p.season.snap, pct, 1], ["Target share", x => x.p.pos === "QB" ? null : x.p.season.tgtShare, pct, 1],
      ["Rush share", x => x.p.pos === "WR" || x.p.pos === "TE" ? null : x.p.season.rushShare, pct, 1],
      ["WOPR", x => x.p.pos === "QB" ? null : x.p.season.wopr, f2, 1],
      ["Red-zone chances/g", x => x.p.season.rzTgt + x.p.season.rzCar, f1, 1],
      ["Boom rate", x => x.m.boom, pct, 1], ["Bust rate", x => x.m.bust, pct, -1], ["Points from TDs", x => x.m.tdShare, pct, -1],
    ];
    const xs = all.map(({ p, side }) => ({ p, side, ...info.get(p.id) }));
    h2h = `<section class="section"><div class="section-head"><h2>Head to head</h2><span class="muted" style="font-size:13px">Green is better on each line</span></div>
      <div class="table-box"><table class="h2h">
        <thead><tr><th class="sticky l" scope="col">Stat</th>${xs.map(x => `<th scope="col" class="${x.side}">${esc(lastName(x.p.name))}<small>${x.side === "give" ? "You give" : "You get"}</small></th>`).join("")}</tr></thead>
        <tbody>
          <tr><th class="sticky l" scope="row">Form</th>${xs.map(x => `<td><span class="tag ${x.form.cls}">${x.form.label}</span></td>`).join("")}</tr>
          <tr><th class="sticky l" scope="row">Trade timing</th>${xs.map(x => { const [l, c] = timingLabel(x.timing.k, x.side); return `<td><span class="tag ${c}">${l}</span></td>`; }).join("")}</tr>
          <tr><th class="sticky l" scope="row">Status</th>${xs.map(x => `<td>${injBadge(x.p) || `<span class="muted">Healthy</span>`}</td>`).join("")}</tr>
          ${metrics.map(([label, get, fmt, dir]) => {
            const vals = xs.map(get), nums = vals.filter(v => v != null && !Number.isNaN(v));
            const lo = Math.min(...nums), hi = Math.max(...nums);
            // Neutral when the values are within 5% (or the stat isn't comparable across positions).
            const close = nums.length < 2 || (hi - lo) <= 0.05 * Math.max(Math.abs(hi), Math.abs(lo), 1e-9);
            const mixedPos = label === "Position rank" && new Set(xs.map(x => x.p.pos)).size > 1;
            return `<tr><th class="sticky l" scope="row">${label}</th>${xs.map((x, i) => {
              const v = vals[i];
              if (v == null || Number.isNaN(v)) return `<td class="muted">—</td>`;
              if (close || mixedPos) return `<td>${fmt(v, x)}</td>`;
              const tt = (v - lo) / (hi - lo), score = dir > 0 ? tt : 1 - tt;
              return `<td class="scale" style="background:${scaleColor(score, 0, 0.5, 1, YELLOW)}">${fmt(v, x)}</td>`;
            }).join("")}</tr>`;
          }).join("")}
        </tbody></table></div></section>`;
  }

  $("#page").innerHTML = `
    ${pageHead(`Week ${D.week} · ${esc(fmtLabel())}`, "Trade Analyzer", "Put in a trade and see who wins it: rest-of-season value, playoff schedule, usage, form and whether now is the time to buy or sell.")}
    ${t.example ? `<div class="panel panel-pad example-bar"><span><strong>Example trade.</strong> <span class="muted">Add your own players to either side to start.</span></span><span style="display:flex;gap:8px"><button type="button" class="btn small" data-action="tkeep">Edit this one</button><button type="button" class="btn small" data-action="tclear">Start empty</button></span></div>` : ""}
    <section class="trade-sides">${sideList("give", give)}<div class="trade-arrow" aria-hidden="true">⇄</div>${sideList("get", get)}</section>
    ${signedIn() && account.trades.length ? `<div class="saved-trades"><span class="muted">Saved trades:</span>${account.trades.slice(0, 8).map(x => `<button type="button" class="chip" data-action="tradeLoad" data-id="${x.id}">${esc(x.name)}</button>`).join("")}${account.trades.length > 8 ? `<a href="#account">All ${account.trades.length} →</a>` : ""}</div>` : ""}
    ${verdictHtml}
    ${all.length ? `<section class="tcards">${all.map(card).join("")}</section>` : ""}
    ${h2h}
    ${methodLink("trade values")}`;
}
// ================================================================== CONTENT PAGES
function articlePage(eyebrow, title, lede, sections, toc) {
  return `<article class="article">
    ${pageHead(eyebrow, title, lede)}
    ${toc ? `<nav class="toc panel" aria-label="On this page"><span class="muted">On this page</span>${sections.map((x, i) => `<button type="button" class="chip" data-action="goto" data-target="sec-${i}">${x[0]}</button>`).join("")}</nav>` : ""}
    ${sections.map((x, i) => `<section class="article-sec" id="sec-${i}"><h2>${x[0]}</h2>${x[1]}</section>`).join("")}
  </article>`;
}
ACTIONS.goto = el => { const t = document.getElementById(el.dataset.target); if (t) t.scrollIntoView({ behavior: "smooth", block: "start" }); };

function renderAbout() {
  $("#page").innerHTML = articlePage("About", "Matchups you can sleep on",
    "The Sports Mattress started as a set of hand-made weekly matchup spreadsheets. Now the charts build themselves, with a few more tools around them.", [
    ["What it is", `<p>Free fantasy football research, built around one idea: who a player faces matters. Every week we rank all 32 defenses by what they give up to quarterbacks, running backs, receivers and tight ends, color them from tough to great, and put them next to the players who face them.</p>
      <p>Around the charts are the tools fantasy managers use most: <a href="#start-sit">Start / Sit</a> comparisons, a <a href="#my-team">lineup builder</a>, a <a href="#trade">Trade Analyzer</a>, <a href="#players">player usage</a> (snap share, target share, red-zone chances), <a href="#schedule">strength of schedule</a> and <a href="#teams">team tendencies</a>.</p>`],
    ["When it updates", `<p>Everything rebuilds automatically <strong>every morning at 5am</strong> Eastern: new matchups once the week's games are final, plus the latest injury reports, depth charts, betting lines and kickoff forecasts.</p>`],
    ["Where the numbers come from", `<p>Stats, schedules, betting lines, depth charts, injury reports, snap counts and play-by-play come from <a href="https://github.com/nflverse/nflverse-data" target="_blank" rel="noopener">nflverse</a>, an open-source NFL data project. Kickoff weather comes from <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a>. See <a href="#how-it-works">How It Works</a> for how each number is calculated.</p>`],
    ["Contact", `<p>Questions, ideas or something look off? Email <a href="mailto:${CONTACT}">${CONTACT}</a>.</p>`],
    ["Not affiliated", `<p>The Sports Mattress is an independent fan project. It isn't affiliated with or endorsed by the NFL, its teams or any fantasy platform.</p>`],
  ]);
}

function renderHow() {
  const f = fmtLabel();
  $("#page").innerHTML = articlePage("Methodology", "How It Works",
    "What every number on the site means and how it's calculated.", [
    ["Scoring", `<p>4 points per passing TD, 1 point per 25 passing yards, 1 per 10 rushing or receiving yards, 6 per rushing or receiving TD, 2 per two-point conversion, −2 per interception or fumble lost. PPR adds 1 point per catch, Half PPR 0.5. Switch formats with the PPR / Half PPR / Standard control at the top of any page.</p>`],
    ["Matchup charts", `<ul>
      <li><strong>Rank</strong>: each defense's fantasy points allowed per game to the position, 1 (fewest, tough) to 32 (most, great). Charts are sorted with the best matchups first.</li>
      <li><strong>FPPG</strong>: fantasy points allowed per game to the position. <strong>PA Wk</strong>: what the defense gave up last week, and who scored the most.</li>
      <li>The other columns are per-game stats the defense allows to the position. QB passing numbers count every pass thrown against the defense.</li>
      <li><strong>Team Tot</strong>: the team's projected points, from the betting spread and over/under. <strong>Weather</strong>: the kickoff-hour forecast for the stadium; domes and closed roofs show as indoors.</li>
      <li>Players come from the latest depth chart. A second RB or TE is listed when he's scoring at least 60% as much as the starter over the last 3 games.</li></ul>`],
    ["Projections and Start / Sit", `<p>A player's projection is his scoring rate (60% season average, 40% last 3 games) multiplied by a matchup adjustment: how many points this week's opponent allows to his position compared with the league average. The adjustment is halved and capped at ±25%, because ten or so games of defensive results are noisy.</p>
      <p>Start / Sit compares two projections. Under 1 point apart is a toss-up. Players ruled out or on bye can't be started, and a doubtful player loses to a healthy one. <strong>My Team</strong> fills each lineup spot with the highest-projected eligible player: fixed positions first, then flex.</p>`],
    ["Trade Analyzer", `<ul>
      <li><strong>Rest-of-season value</strong>: the scoring rate above for every remaining game through Week ${FANTASY_END}, each adjusted for that opponent (effect halved, capped at ±20%). Games he's ruled out of are removed, and a player who has missed 2+ straight games loses another week.</li>
      <li><strong>Trade value</strong>: projected points above a waiver-level replacement at his position (about QB${replRank("QB")}, RB${replRank("RB")}, WR${replRank("WR")}, TE${replRank("TE")} in a ${leagueSettings().size}-team, ${leagueSettings().sf ? "superflex" : "1-QB"} league; signed-in users can change this in their account settings), plus a little for depth. Each side's best player counts in full; extra players count ${DEPTH_WEIGHTS.slice(1, 4).map(w => Math.round(w * 100) + "%").join(", ")} and so on. Within 5% is a fair trade.</li>
      <li><strong>Trade timing</strong> weighs recent form, touchdown dependence, changes in target or rush share and the next four opponents. "Good time to sell" means his value is probably near its peak; "selling low" means it's likely to recover.</li>
      <li><strong>Playoffs</strong> are Weeks 15–17.</li></ul>`],
    ["Usage stats", `<ul>
      <li><strong>Snap share</strong>: share of the team's offensive snaps.</li>
      <li><strong>Target share</strong>: share of team targets in the games he played. <strong>Air yards share</strong>: share of the team's air yards (how far downfield passes travel).</li>
      <li><strong>WOPR</strong>: 1.5 × target share + 0.7 × air yards share. Above 0.5 is elite for a receiver.</li>
      <li><strong>Rush share</strong>: share of team carries. <strong>Red-zone chances</strong>: targets plus carries inside the opponent's 20. <strong>Goal-line carries</strong>: inside the 5.</li>
      <li><strong>Hot / cold</strong>: last 3 games at least 20% and 3 points above (or below) his season average. <strong>Boom / bust</strong>: weeks above the 80th percentile, or below the 25th, of weekly scores by starter-level players at his position.</li></ul>`],
    ["Strength of schedule", `<p>Each remaining opponent is colored by its rank in ${esc(f)} points allowed to the position (32 = softest). Next 4, rest of season and Weeks 15–17 are averages of those ranks. Ranks use this season's results, so they shift as the season goes on.</p>`],
    ["Team tendencies", `<ul>
      <li><strong>Pass rate</strong>: share of plays that are dropbacks. <strong>Neutral pass rate</strong>: the same on 1st and 2nd down while the game is close (win probability 20–80%, first three quarters).</li>
      <li><strong>PROE</strong>: pass rate over expected for the situation. <strong>RZ plays</strong>: snaps inside the opponent's 20 per game.</li></ul>`],
    ["Data and updates", `<p>Data from <a href="https://github.com/nflverse/nflverse-data" target="_blank" rel="noopener">nflverse</a> and <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a>, rebuilt every morning at 5am Eastern. Current data: ${D.season} season, stats through Week ${D.statsThrough}.</p>`],
  ], true);
}

function renderPrivacy() {
  $("#page").innerHTML = articlePage("Legal", "Privacy", "Accounts are optional. Here's exactly what we keep and why.", [
    ["Without an account", `<p>Everything you enter (your roster, Start / Sit picks, trades and scoring format) is saved only in your browser's local storage. It stays on your device and isn't sent to us. Clearing your browser data removes it.</p>`],
    ["With an account", `<p>If you create an account we store your <strong>email address</strong>, an optional <strong>display name</strong>, your <strong>password</strong> (as a secure hash we can't read), and what you choose to save: <strong>teams, saved trades, watchlist and settings</strong> (scoring format, league size, superflex). This is used only to run your account. We don't sell it or share it.</p>
      <p>Account data is stored with <a href="https://supabase.com/" target="_blank" rel="noopener">Supabase</a> in the United States. Each account can only read and change its own data. You stay logged in on a device until you log out.</p>`],
    ["Payments", `<p>Pro payments are handled by <a href="https://stripe.com/privacy" target="_blank" rel="noopener">Stripe</a>. Your card details go straight to Stripe and never touch our servers. We keep your plan, its status and renewal date, and the Stripe customer ID that links them to your account.</p>`],
    ["League imports", `<p>If you import a team from <strong>Sleeper</strong> or <strong>ESPN</strong>, your browser reads your league's rosters and settings directly from that site. We never ask for or see your password there, and we can't change anything in your leagues.</p>
      <p>For <strong>Yahoo</strong>, you log in on Yahoo's own site and approve read-only access. Yahoo gives us a one-time code, which our server exchanges for a short-lived key, uses once to read your leagues and rosters, and then discards. We don't store it.</p>
      <p>With an account we save your Sleeper username and the imported rosters (with their league IDs) so they stay in sync. Pasted rosters are matched in your browser and aren't sent anywhere.</p>`],
    ["Deleting your data", `<p>Delete your account any time from <a href="#account">Your Account</a>. That permanently removes your login and everything saved to it.</p>`],
    ["Emails", `<p>We email you for account tasks you start, like confirming your address or resetting your password.</p>
      <p>If you sign up for the <strong>weekly email</strong>, we store your email address, when and where on the site you signed up, and whether you've unsubscribed. We use it only to send that email (a welcome note, then one email a week during the season with matchups, start/sit calls and occasional offers from partners). Every email has an unsubscribe link, and unsubscribing stops all of them. Emails are sent through <a href="https://resend.com/" target="_blank" rel="noopener">Resend</a>. We don't sell or share the list.</p>`],
    ["Analytics", `<p>We use Google Analytics, through Google Tag Manager, to count visits and see which pages and tools people use. It uses cookies and collects standard information such as pages viewed, approximate location, device and browser. We don't send it your email, roster or anything you type. Analytics cookies are only used if you allow them: visitors in the EU, UK and Switzerland are asked first, and anyone can accept or reject them in <button type="button" class="link-btn" data-cookie-settings>cookie settings</button> (also linked at the bottom of every page). You can also use Google's <a href="https://tools.google.com/dlpage/gaoptout" target="_blank" rel="noopener">opt-out add-on</a>.</p>`],
    ["Advertising", `<p>Visitors and free accounts may see ads served by Google AdSense. Google and its partners use cookies to serve ads based on your visits to this and other websites. We ask Google for non-personalized ads, which still use cookies for things like frequency capping and fraud prevention. Learn more, or turn off personalized ads, in <a href="https://policies.google.com/technologies/ads" target="_blank" rel="noopener">Google's ad settings and policies</a>. <strong>Sports Mattress Pro members don't see ads.</strong></p>`],
    ["What we don't collect", `<p>No payment details and no advertising trackers. We don't sell your information.</p>`],
    ["Other services", `<p>To show the site, your browser loads fonts from Google Fonts, player photos from NFL.com and team logos from ESPN. Those services receive standard request information (like your IP address) under their own privacy policies. The site is hosted on GitHub Pages.</p>`],
    ["Contact", `<p>Questions about your data, or want it removed? Email <a href="mailto:${CONTACT}">${CONTACT}</a>.</p>`],
    ["Changes", `<p>If this changes, this page will be updated first.</p>`],
  ]);
}

function renderTerms() {
  $("#page").innerHTML = articlePage("Legal", "Terms of Use", "By using The Sports Mattress you agree to these terms.", [
    ["For entertainment and research", `<p>Projections, rankings, grades and trade verdicts are estimates from public data and simple models. They aren't guarantees, and they aren't betting or financial advice. Make your own decisions.</p>`],
    ["Accuracy", `<p>Data comes from third-party sources and is updated on a schedule, so it can be incomplete, delayed or wrong, especially around late injury news. The site is provided "as is", without warranties of any kind.</p>`],
    ["Not affiliated", `<p>The Sports Mattress isn't affiliated with or endorsed by the NFL, its teams, ESPN or any fantasy platform. Team names, logos and player images belong to their owners and are shown for identification only.</p>`],
    ["Accounts", `<p>Accounts are free and optional. Keep your password private; you're responsible for activity on your account. We may remove accounts used for abuse or automated scraping. You can delete your account at any time.</p>`],
    ["Sports Mattress Pro", `<p>Pro is an optional subscription at $10 a month or $90 a year, billed in advance through Stripe and renewing automatically until you cancel. Cancel anytime from Your Account; you keep Pro until the end of the period you've paid for. Free accounts get 5 views of the Sports Betting page's daily plays.</p>
      <p>Sports betting picks are for entertainment and information only. Past results don't guarantee future results. You must be 21 or older and in a place where sports betting is legal. If you or someone you know has a gambling problem, call 1-800-GAMBLER.</p>`],
    ["Data sources", `<p>Stats from <a href="https://github.com/nflverse/nflverse-data" target="_blank" rel="noopener">nflverse</a>. Weather from <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a>.</p>`],
    ["Changes", `<p>These terms may change; the version on this page is the current one.</p>`],
  ]);
}
// ================================================================== ACCOUNTS (Supabase)
// Sign-up, login and saved data. The anon key is public by design; row level security in the
// database limits every user to their own rows.
const SB_CFG = window.TSM_SB || {};
// Email links (confirm sign-up, password reset) land here with details in the #hash. Read them before the
// Supabase client consumes and clears them, so we can say what happened.
const MIN_PASSWORD = 10;   // keep in sync with Supabase: Authentication → Sign In / Providers → Email → minimum password length
const AUTH_LANDING = (() => {
  const h = new URLSearchParams((location.hash || "").replace(/^#/, ""));
  if (h.get("error_description")) return { error: h.get("error_description").replace(/\+/g, " ") };
  return h.get("type") ? { type: h.get("type") } : null;
})();
const sb = window.supabase && SB_CFG.url ? window.supabase.createClient(SB_CFG.url, SB_CFG.key, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: "tsm-auth" },
}) : null;
const account = { user: null, profile: null, teams: [], activeTeamId: null, trades: [], watch: new Set(), loaded: false, recovery: false };

function toast(msg, kind = "") {
  let el = $("#toast");
  if (!el) { el = document.createElement("div"); el.id = "toast"; el.setAttribute("role", "status"); document.body.appendChild(el); }
  el.className = "toast show " + kind; el.textContent = msg;
  clearTimeout(toast.t); toast.t = setTimeout(() => { el.className = "toast " + kind; }, 2600);
}
function signedIn() { return !!account.user; }
function displayName() { return (account.profile && account.profile.display_name) || (account.user && account.user.email.split("@")[0]) || ""; }
function friendlyError(e) {
  const m = (e && (e.message || e.error_description)) || String(e);
  if (/invalid login credentials/i.test(m)) return "That email and password don't match. Check them and try again.";
  if (/email not confirmed/i.test(m)) return "Confirm your email first: open the link we sent you, then log in.";
  if (/already registered|already been registered/i.test(m)) return "There's already an account with that email. Log in instead, or reset your password.";
  if (/rate limit/i.test(m)) return "Too many attempts. Wait a few minutes and try again.";
  if (/error sending|not authorized/i.test(m)) return "We couldn't send the email right now. Try again later.";
  if (/password/i.test(m) && /characters|short|weak/i.test(m)) return `Use a password of at least ${MIN_PASSWORD} characters.`;
  return m;
}

async function loadCloud() {
  if (!sb || !account.user) return;
  const uid = account.user.id;
  const [prof, teams, trades, watch] = await Promise.all([
    sb.from("profiles").select("*").eq("id", uid).maybeSingle(),
    sb.from("teams").select("*").order("created_at"),
    sb.from("saved_trades").select("*").order("created_at", { ascending: false }),
    sb.from("watchlist").select("player_id"),
  ]);
  account.profile = prof.data || { id: uid, scoring: state.fmt, lineup_format: "standard", league_size: 12, superflex: false };
  account.teams = teams.data || [];
  account.trades = trades.data || [];
  account.watch = new Set((watch.data || []).map(r => r.player_id));
  account.activeTeamId = account.profile.active_team_id || (account.teams[0] && account.teams[0].id) || null;
  const adm = await sb.rpc("is_admin");
  account.isAdmin = adm.data === true;
  await loadPro();
  if (account.isAdmin) pendingCount();
  // First login on this device: bring over a team built while logged out.
  const local = store.get("tsm-roster", null);
  if (!account.teams.length && Array.isArray(local) && local.length) {
    const t = await createTeam("My Team", local.filter(id => byId.has(id)), store.get("tsm-slots", "standard"), true);
    if (t) toast("Your team was saved to your account.");
  }
  if (account.profile.scoring && D.formats[account.profile.scoring]) { state.fmt = account.profile.scoring; store.set("tsm-fmt", state.fmt); }
  account.loaded = true;
  clearSettingsCaches();
}

// Pages that ask people to log in (Gambling) remember themselves so login/sign-up comes back to them.
function takeReturn() { const r = store.get("tsm-return", null); store.set("tsm-return", null); return r; }
// Ads (Google AdSense) start paused on every page. Resume them once we know the visitor isn't Pro.
let adsResumed = false;
function adsDecide() {
  if (adsResumed || isPro()) return;
  adsResumed = true;
  (window.adsbygoogle = window.adsbygoogle || []).pauseAdRequests = 0;
}
function initAuth() {
  renderAcct();
  if (!sb) { adsDecide(); return; }
  if (AUTH_LANDING && AUTH_LANDING.error) {
    toast(/expired|invalid/i.test(AUTH_LANDING.error) ? "That email link has expired. Log in, or request a new link." : AUTH_LANDING.error, "bad");
  } else if (AUTH_LANDING && AUTH_LANDING.type === "signup") {
    setTimeout(() => { toast("Email confirmed. Welcome to The Sports Mattress!"); if (state.page === "home") navigate(takeReturn() || "my-team"); }, 600);
  }
  sb.auth.onAuthStateChange((event, session) => {
    const was = account.user && account.user.id;
    const firstCheck = !account.ready;
    account.ready = true;   // the saved session has been checked (signed in or not)
    account.user = session ? session.user : null;
    if (event === "PASSWORD_RECOVERY") { account.recovery = true; navigate("reset"); }
    if (account.user && account.user.id !== was) {
      // Defer database calls out of the auth callback, as Supabase recommends.
      setTimeout(() => loadCloud().then(() => { renderAcct(); render(); adsDecide(); }), 0);
    } else if (!account.user && was) {
      Object.assign(account, { profile: null, teams: [], activeTeamId: null, trades: [], watch: new Set(), loaded: false, isAdmin: false, pro: false }); pro.sub = null;
      clearSettingsCaches(); renderAcct(); render();
    }
    renderAcct();
    if (firstCheck && !account.user && ["account", "write", "moderate", "sports-betting", "pro"].includes(state.page)) render();
    if (firstCheck && !account.user) adsDecide();
  });
}

function renderAcct() {
  const html = signedIn()
    ? (account.isAdmin && blog.pending ? `<a class="btn small mod-pill" href="#moderate" title="Forum posts waiting for your approval">Review ${blog.pending}</a>` : "") + `<a class="acct-chip" href="#account" title="Your account"><span class="acct-av">${esc(initials(displayName()) || "?")}</span><span class="acct-name">${esc(displayName())}</span></a>`
    : `<a class="btn small ghost-inv" href="#login">Log in</a><a class="btn small" href="#signup">Sign up</a>`;
  const a = $("#acct"); if (a) a.innerHTML = sb ? html : "";
  cleanLinks($("#acct"));
  const m = $("#navAcct");
  if (m) m.innerHTML = !sb ? "" : signedIn()
    ? `<a href="#account">My Account (${esc(displayName())})</a>`
    : `<a href="#login">Log in</a><a href="#signup">Create account</a>`;
  cleanLinks($("#navAcct"));
}


// ---------------------------------------------------------------- League import (Sleeper, ESPN, Yahoo, paste)
// Sleeper and ESPN are read straight from the browser (both allow it, no login for public leagues). Yahoo needs a
// Yahoo login, so a small Supabase function swaps the login code for the user's leagues. Players are matched by
// Sleeper ID ("sl") and ESPN ID ("es") from data.json, and by name for Yahoo and pasted rosters.
const PROVIDERS = { sleeper: "Sleeper", espn: "ESPN", yahoo: "Yahoo" };
const SLEEPER = "https://api.sleeper.app/v1";
const ESPN_API = "https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl";
const YAHOO_FN = (SB_CFG.url || "") + "/functions/v1/yahoo";
const SITE = SB_CFG.site || location.origin + "/";
const imp = {
  tab: store.get("tsm-imp-tab", "sleeper"), busy: false, error: "",
  sleeper: { user: null, leagues: null }, espn: { league: null, hint: null }, yahoo: { config: undefined, leagues: null }, paste: { ids: null },
  leagueData: new Map(), syncing: new Set(), synced: new Set(),
};
function impError(e) {
  return e && e.message && !/sleeper-down|timeout|fetch|network|load failed/i.test(e.message) ? e.message : "That site didn't respond. Try again in a minute.";
}
async function getJSON(url, opts) {
  const r = await within(fetch(url, opts), 15000);
  if (!r.ok) { const err = new Error("http " + r.status); err.status = r.status; throw err; }
  return r.json();
}

// ---- player matching
let idx = null;
function playerIndex() {
  if (idx) return idx;
  idx = { sl: new Map(), es: new Map(), npt: new Map(), np: new Map(), ltp: new Map() };
  const add = (m, k, p) => { if (!m.has(k)) m.set(k, []); m.get(k).push(p); };
  D.players.forEach(p => {
    if (p.sl) idx.sl.set(String(p.sl), p);
    if (p.es) idx.es.set(String(p.es), p);
    const k = nameKey(p.name);
    add(idx.npt, `${k}|${p.pos}|${p.team}`, p); add(idx.np, `${k}|${p.pos}`, p); add(idx.ltp, `${k.split(" ").pop()}|${p.team}|${p.pos}`, p);
  });
  return idx;
}
function nameKey(n) {
  return String(n || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[.'’-]/g, "")
    .replace(/\b(jr|sr|ii|iii|iv|v)\b/g, "").replace(/\s+/g, " ").trim();
}
const TEAM_FIX = { LAR: "LA", WSH: "WAS", JAC: "JAX", LVR: "LV", OAK: "LV", SD: "LAC", STL: "LA" };
function byName(name, pos, team) {
  const I = playerIndex(), k = nameKey(name), t = TEAM_FIX[team] || team;
  for (const c of [I.npt.get(`${k}|${pos}|${t}`), I.np.get(`${k}|${pos}`), I.ltp.get(`${k.split(" ").pop()}|${t}|${pos}`)]) if (c && c.length === 1) return c[0];
  return null;
}
// [players we track, how many we skipped (kickers, defenses, deep reserves)]
function matchIds(list, find) {
  const got = []; let missed = 0;
  (list || []).forEach(x => { const p = find(x); if (p) { if (!got.includes(p.id)) got.push(p.id); } else missed++; });
  return { ids: got.slice(0, 40), missed };
}
const slMatch = ids => matchIds(ids, id => playerIndex().sl.get(String(id)));
const esMatch = entries => matchIds(entries, e => playerIndex().es.get(String(((e.playerPoolEntry || {}).player || {}).id)));
const yhMatch = players => matchIds(players, p => byName(p.name, p.pos, p.team));

// ---- lineup formats and league settings
const SLOT_ORDER = ["QB", "RB", "WR", "TE", "FLEX", "WRRB", "REC", "SFLEX"];
function formatFromSlots(slots) {
  slots = slots.filter(x => ELIGIBLE[x]).sort((a, b) => SLOT_ORDER.indexOf(a) - SLOT_ORDER.indexOf(b)).slice(0, 20);
  if (!slots.length) return "standard";
  const preset = Object.entries(SLOT_SETS).find(([, v]) => v.slots.slice().sort().join() === slots.slice().sort().join());
  return preset ? preset[0] : "c:" + slots.join(",");
}
const recToFmt = r => (r == null || r >= 1 ? "ppr" : r >= 0.5 ? "half" : "std");
const isSf = fmt => { const s = slotSet(fmt).slots; return s.includes("SFLEX") || s.filter(x => x === "QB").length > 1; };
function describeLeague(L) { return `${L.size || "?"} teams · ${D.formats[L.scoring]}${isSf(L.fmt) ? " · Superflex" : ""}${L.extra ? " · " + L.extra : ""}`; }
async function applyLeagueSettings(L) {
  const size = Math.min(20, Math.max(6, L.size || 12)), sf = isSf(L.fmt);
  state.fmt = L.scoring; store.set("tsm-fmt", L.scoring);
  if (signedIn() && account.profile) await saveProfile({ scoring: L.scoring, league_size: size, superflex: sf }, "");
  else store.set("tsm-league", { size, sf });
  clearSettingsCaches();
}

// ---- saving an imported roster: a saved team (signed in, one per league) or this browser's roster
function teamLink(t) {
  if (!t) return null;
  if (t.provider && t.provider_league_id) return { provider: t.provider, league_id: t.provider_league_id, team_id: t.provider_team_id, synced: t.provider_synced_at };
  if (t.sleeper_league_id) return { provider: "sleeper", league_id: t.sleeper_league_id, team_id: t.sleeper_roster_id != null ? String(t.sleeper_roster_id) : null, synced: t.sleeper_synced_at };
  return null;
}
function localLink() {
  const l = store.get("tsm-link", null);
  if (l && l.provider) return l;
  const old = store.get("tsm-sleeper", null);   // first version stored Sleeper links here
  return old && old.league_id ? { provider: "sleeper", league_id: old.league_id, team_id: String(old.roster_id), user_id: old.user_id, name: old.name, synced: old.synced } : null;
}
function linkedLeague() {
  if (signedIn() && account.loaded) {
    const t = activeTeam(), l = teamLink(t);
    return l ? { ...l, name: t.name, team: t, user_id: account.profile && account.profile.sleeper_user_id } : null;
  }
  return localLink();
}
function isImported(provider, leagueId) {
  if (signedIn() && account.loaded) return account.teams.some(t => { const l = teamLink(t); return l && l.provider === provider && l.league_id === String(leagueId); });
  const l = localLink(); return !!l && l.provider === provider && l.league_id === String(leagueId);
}
async function saveImported(L, opts = {}) {
  const name = String(L.name || "").trim().slice(0, 40).trim() || `${PROVIDERS[L.provider]} team`;
  const now = new Date().toISOString();
  if (signedIn() && account.loaded) {
    let t = account.teams.find(x => { const l = teamLink(x); return l && l.provider === L.provider && l.league_id === String(L.league_id); });
    const row = { name: t ? t.name : name, player_ids: L.ids, lineup_format: L.fmt, provider: L.provider, provider_league_id: String(L.league_id),
                  provider_team_id: String(L.team_id), provider_synced_at: now };
    if (t) {
      const { error } = await sb.from("teams").update(row).eq("id", t.id);
      if (error) throw new Error(friendlyError(error));
      Object.assign(t, row);
    } else {
      const { data, error } = await sb.from("teams").insert(row).select().single();
      if (error) throw new Error(friendlyError(error));
      account.teams.push(data); t = data;
    }
    if (!opts.keepActive) await setActiveTeam(t.id, true);
  } else {
    store.set("tsm-roster", L.ids); store.set("tsm-slots", L.fmt); store.set("tsm-sleeper", null);
    store.set("tsm-link", { provider: L.provider, league_id: String(L.league_id), team_id: String(L.team_id), user_id: L.user_id || null, name, synced: now });
  }
  imp.synced.add(`${L.provider}:${L.league_id}`);
  return name;
}
async function finishImport(L, quietSettings) {
  const name = await saveImported(L);
  if (!quietSettings) await applyLeagueSettings(L);
  toast(`Imported ${L.ids.length} players from “${name}”${L.missed ? ` (${L.missed} kickers, defenses or deep reserves skipped)` : ""}. Scoring set to ${D.formats[L.scoring]}.`);
  imp.sleeper.leagues = null; imp.espn.league = null; imp.yahoo.leagues = null; imp.error = ""; imp.open = false;
  navigate("my-team"); render();
}

// ---- Sleeper
const SL_SLOT = { QB: "QB", RB: "RB", WR: "WR", TE: "TE", FLEX: "FLEX", SUPER_FLEX: "SFLEX", WRRB_FLEX: "WRRB", REC_FLEX: "REC" };
function slUsername() { return (account.profile && account.profile.sleeper_username) || store.get("tsm-sleeper-user", "") || ""; }
function sleeperLeagueInfo(lg) {
  const fmt = formatFromSlots((lg.roster_positions || []).map(x => SL_SLOT[x]).filter(Boolean));
  const type = lg.settings && lg.settings.type;
  return { provider: "sleeper", league_id: lg.league_id, name: lg.name, size: lg.total_rosters, fmt, scoring: recToFmt((lg.scoring_settings || {}).rec),
           extra: type === 2 ? "Dynasty" : type === 1 ? "Keeper" : "" };
}
async function sleeperFind(username) {
  username = String(username || "").trim().replace(/^@/, "");
  if (!username) { imp.error = "Enter your Sleeper username."; return render(); }
  Object.assign(imp, { busy: true, error: "" }); imp.sleeper.leagues = null; render();
  try {
    const user = await getJSON(`${SLEEPER}/user/${encodeURIComponent(username)}`);
    if (!user || !user.user_id) throw new Error(`We couldn't find a Sleeper user named “${username}”. Use your username (in the Sleeper app: Settings → Profile), not your display name.`);
    let season = String(D.season);
    try { const st = await getJSON(`${SLEEPER}/state/nfl`); season = String(st.league_season || st.season || season); } catch (e) { /* use ours */ }
    let leagues = (await getJSON(`${SLEEPER}/user/${user.user_id}/leagues/nfl/${season}`)) || [];
    if (!leagues.length && season !== String(D.season)) leagues = (await getJSON(`${SLEEPER}/user/${user.user_id}/leagues/nfl/${D.season}`)) || [];
    imp.sleeper = { user, leagues };
    store.set("tsm-sleeper-user", user.username || username);
    if (signedIn() && account.profile && (account.profile.sleeper_user_id !== user.user_id || account.profile.sleeper_username !== (user.username || username)))
      saveProfile({ sleeper_username: (user.username || username).slice(0, 40), sleeper_user_id: user.user_id }, "");
    if (!leagues.length) imp.error = `No NFL leagues for ${user.display_name || username} this season.`;
  } catch (e) { imp.error = impError(e); }
  imp.busy = false; render();
}
async function sleeperRoster(leagueId, userId, rosterId) {
  const rosters = (await getJSON(`${SLEEPER}/league/${leagueId}/rosters`)) || [];
  const r = rosters.find(x => rosterId != null && String(x.roster_id) === String(rosterId)) ||
            rosters.find(x => userId && (x.owner_id === userId || (x.co_owners || []).includes(userId)));
  if (!r) throw new Error("You don't have a team in that league.");
  return r;
}
async function sleeperImport(lg) {
  const r = await sleeperRoster(lg.league_id, imp.sleeper.user.user_id);
  return { ...sleeperLeagueInfo(lg), ...slMatch(r.players), team_id: r.roster_id, user_id: imp.sleeper.user.user_id };
}

// ---- ESPN
const ES_SLOT = { 0: "QB", 2: "RB", 3: "WRRB", 4: "WR", 5: "REC", 6: "TE", 7: "SFLEX", 23: "FLEX" };
function parseEspn(input) {
  const s = String(input || "").trim();
  const id = (s.match(/leagueId=(\d+)/i) || s.match(/^(\d{3,12})$/) || [])[1];
  const team = (s.match(/teamId=(\d+)/i) || [])[1];
  return { id, team };
}
async function espnLeague(id) {
  const views = "view=mTeam&view=mRoster&view=mSettings";
  let lastErr;
  for (const season of [D.season, D.season + 1]) {
    try { return await getJSON(`${ESPN_API}/seasons/${season}/segments/0/leagues/${id}?${views}`, { credentials: "include" }); }
    catch (e) { lastErr = e; if (e.status !== 404) break; }
  }
  if (lastErr && lastErr.status === 401) throw new Error("That ESPN league is private. Ask your league manager to turn on “Make league viewable to public” (LM Tools → League Settings → Basic Settings), or use Paste to copy your roster in.");
  if (lastErr && lastErr.status === 404) throw new Error("We couldn't find that ESPN league. Check the league ID: it's the number after leagueId= in your league's web address.");
  throw lastErr;
}
function espnInfo(L) {
  const st = L.settings || {}, counts = (st.rosterSettings || {}).lineupSlotCounts || {};
  const slots = []; Object.entries(counts).forEach(([k, n]) => { if (ES_SLOT[k]) for (let i = 0; i < n; i++) slots.push(ES_SLOT[k]); });
  const rec = ((st.scoringSettings || {}).scoringItems || []).find(x => x.statId === 53);
  const members = new Map((L.members || []).map(m => [m.id, m.displayName || ""]));
  const teams = (L.teams || []).map(t => ({
    id: t.id, name: String(t.name || [t.location, t.nickname].filter(Boolean).join(" ") || t.abbrev || `Team ${t.id}`).trim(),
    owner: (t.owners || []).map(o => members.get(o)).filter(Boolean).join(", "),
    entries: ((t.roster || {}).entries) || [],
  }));
  return { provider: "espn", league_id: String(L.id), name: st.name || "ESPN league", size: st.size || teams.length, fmt: formatFromSlots(slots), scoring: recToFmt(rec ? rec.points : 0), teams };
}
async function espnFind(input) {
  const { id, team } = parseEspn(input);
  if (!id) { imp.error = "Paste your ESPN league's web address, or just the league ID number."; return render(); }
  Object.assign(imp, { busy: true, error: "" }); imp.espn.league = null; render();
  try {
    const info = espnInfo(await espnLeague(id));
    imp.espn = { league: info, hint: team || null };
    store.set("tsm-espn-league", id);
    imp.leagueData.set(`espn:${info.league_id}`, info.teams.map(t => ({ team_id: String(t.id), name: t.name, ids: esMatch(t.entries).ids })));
  } catch (e) { imp.error = impError(e); }
  imp.busy = false; render();
}

// ---- Yahoo
async function yahooConfig() {
  if (imp.yahoo.config !== undefined || !SB_CFG.url) return imp.yahoo.config;
  imp.yahoo.config = null;
  try { imp.yahoo.config = await getJSON(YAHOO_FN); } catch (e) { imp.yahoo.config = { configured: false }; }
  if (imp.tab === "yahoo") render();
  return imp.yahoo.config;
}
function yahooConnect() {
  const c = imp.yahoo.config;
  if (!c || !c.configured) return;
  const st = Math.random().toString(36).slice(2) + Date.now().toString(36);
  try { sessionStorage.setItem("tsm-yahoo-state", st); } catch (e) { /* ignore */ }
  store.set("tsm-imp-tab", "yahoo");
  location.href = "https://api.login.yahoo.com/oauth2/request_auth?" + new URLSearchParams({
    client_id: c.client_id, redirect_uri: SITE + "yahoo/", response_type: "code", state: st, language: "en-us" });
}
// After Yahoo's login, /yahoo/ hands the code to My Team; read the leagues once.
async function yahooReturn() {
  let ret = null, expect = null;
  try { ret = JSON.parse(sessionStorage.getItem("tsm-yahoo-return") || "null"); expect = sessionStorage.getItem("tsm-yahoo-state"); sessionStorage.removeItem("tsm-yahoo-return"); } catch (e) { /* ignore */ }
  if (!ret) return;
  imp.tab = "yahoo";
  if (ret.error || !ret.code) { imp.error = "Yahoo login was cancelled."; return render(); }
  if (!expect || ret.state !== expect) { imp.error = "That Yahoo login expired. Try connecting again."; return render(); }
  Object.assign(imp, { busy: true, error: "" }); render();
  try {
    const r = await within(fetch(YAHOO_FN, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: ret.code, redirect_uri: SITE + "yahoo/" }) }), 30000);
    const data = await r.json();
    if (!r.ok) throw new Error(data.error || "Yahoo didn't respond. Try again in a minute.");
    imp.yahoo.leagues = data.leagues || [];
    const saved = {};
    imp.yahoo.leagues.forEach(lg => {
      const teams = lg.teams.map(t => ({ team_id: t.team_key, name: t.name, ids: yhMatch(t.players).ids }));
      imp.leagueData.set(`yahoo:${lg.league_key}`, teams); saved[lg.league_key] = teams;
    });
    store.set("tsm-yahoo-leagues", saved);   // league-mates' rosters for the Trade Analyzer (Yahoo can't be re-read without a login)
    if (!imp.yahoo.leagues.length) imp.error = "No Yahoo NFL leagues this season on that account.";
  } catch (e) { imp.error = impError(e); }
  imp.busy = false; render();
}
const YH_SLOT = { QB: "QB", RB: "RB", WR: "WR", TE: "TE", "W/R/T": "FLEX", "W/R": "WRRB", "W/T": "REC", "Q/W/R/T": "SFLEX" };
function yahooInfo(lg) {
  const slots = []; (lg.positions || []).forEach(p => { if (YH_SLOT[p.position]) for (let i = 0; i < p.count; i++) slots.push(YH_SLOT[p.position]); });
  const mine = (lg.teams || []).find(t => t.mine) || {};
  return { provider: "yahoo", league_id: lg.league_key, name: lg.name, size: lg.num_teams, fmt: formatFromSlots(slots), scoring: recToFmt(lg.rec), team_id: mine.team_key, ...yhMatch(mine.players) };
}

// ---- Paste: find player names in any copied roster
function pasteFind(text) {
  const t = " " + nameKey(String(text || "").replace(/[\r\n\t,;|•·()[\]]+/g, " ")) + " ";
  const found = [];
  D.players.slice().sort((a, b) => nameKey(b.name).length - nameKey(a.name).length).forEach(p => {
    const k = nameKey(p.name);
    if (k.length > 4 && t.includes(" " + k + " ") && !found.some(f => nameKey(f.name).includes(k))) found.push(p);
  });
  return found.sort((a, b) => POS.indexOf(a.pos) - POS.indexOf(b.pos) || b.ppg.ppr - a.ppg.ppr).slice(0, 40).map(p => p.id);
}

// ---- keeping linked teams in sync (Sleeper and ESPN; Yahoo needs a fresh login, so it's manual)
async function fetchLinkedRoster(L) {
  if (L.provider === "sleeper") return slMatch((await sleeperRoster(L.league_id, L.user_id, L.team_id)).players).ids;
  if (L.provider === "espn") {
    const info = espnInfo(await espnLeague(L.league_id));
    const t = info.teams.find(x => String(x.id) === String(L.team_id));
    if (!t) throw new Error("Your team is no longer in that ESPN league.");
    imp.leagueData.set(`espn:${info.league_id}`, info.teams.map(x => ({ team_id: String(x.id), name: x.name, ids: esMatch(x.entries).ids })));
    return esMatch(t.entries).ids;
  }
  return null;
}
async function leagueSync(force) {
  const L = linkedLeague();
  if (!L || L.provider === "yahoo") return;
  const key = `${L.provider}:${L.league_id}`;
  if (imp.syncing.has(key)) return;
  const age = Date.now() - new Date(L.synced || 0).getTime();
  if (!force && (imp.synced.has(key) || age < 15 * 60 * 1000)) return;
  imp.syncing.add(key); if (force) render();
  try {
    const ids = await fetchLinkedRoster(L);
    const now = new Date().toISOString(), before = roster().ids.slice().sort().join(), changed = before !== ids.slice().sort().join();
    if (L.team) {
      Object.assign(L.team, { player_ids: ids, provider_synced_at: now });
      await sb.from("teams").update({ player_ids: ids, provider_synced_at: now, provider: L.provider, provider_league_id: L.league_id, provider_team_id: L.team_id }).eq("id", L.team.id);
    } else {
      store.set("tsm-roster", ids); store.set("tsm-link", { ...L, synced: now }); store.set("tsm-sleeper", null);
    }
    imp.synced.add(key);
    if (force || changed) toast(changed ? `Roster updated from ${PROVIDERS[L.provider]}` : `Already up to date with ${PROVIDERS[L.provider]}`);
  } catch (e) { if (force) toast(impError(e), "bad"); }
  imp.syncing.delete(key);
  if (["my-team", "trade", "account"].includes(state.page)) render();
}
function leagueAutoSync() { if (linkedLeague()) setTimeout(() => leagueSync(false), 0); }

// ---- UI
function leagueRow(L, action, id, extra = "") {
  const done = isImported(L.provider, L.league_id);
  return `<div class="sl-league"><span class="sl-av" aria-hidden="true">${esc(String(L.name || "?").trim().slice(0, 1).toUpperCase())}</span>
    <div class="meta"><b>${esc(String(L.name || "League").trim())}</b><small class="muted">${esc(extra || describeLeague(L))}</small></div>
    <button type="button" class="btn small ${done ? "" : "primary"}" data-action="${action}" data-id="${esc(id)}">${done ? "Re-import" : "Import"}</button></div>`;
}
function importTab() {
  const t = imp.tab;
  if (t === "sleeper") {
    const lg = imp.sleeper.leagues;
    return `<form id="impSleeper" class="sl-form" novalidate>
        <div class="field"><label for="slUser">Sleeper username</label><input id="slUser" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="40" placeholder="e.g. fantasyking22" value="${esc(imp.sleeper.user ? imp.sleeper.user.username || "" : slUsername())}"></div>
        <button type="submit" class="btn primary" ${imp.busy ? "disabled" : ""}>${imp.busy ? "Looking…" : "Find my leagues"}</button></form>
      <p class="muted sl-note">No password needed. We only read your public leagues and rosters.</p>
      ${impMsg()}
      ${lg && lg.length ? `<div class="sl-leagues">${lg.map(x => leagueRow(sleeperLeagueInfo(x), "impSleeper", x.league_id)).join("")}
        ${signedIn() && lg.length > 1 ? `<button type="button" class="btn small" data-action="impSleeperAll">Import all ${lg.length} leagues</button>` : ""}</div>` : ""}`;
  }
  if (t === "espn") {
    const L = imp.espn.league;
    return `<form id="impEspn" class="sl-form" novalidate>
        <div class="field"><label for="esLeague">ESPN league link or ID</label><input id="esLeague" type="text" autocomplete="off" spellcheck="false" maxlength="300" placeholder="https://fantasy.espn.com/football/team?leagueId=…" value="${esc(store.get("tsm-espn-league", ""))}"></div>
        <button type="submit" class="btn primary" ${imp.busy ? "disabled" : ""}>${imp.busy ? "Looking…" : "Find my league"}</button></form>
      <p class="muted sl-note">Open your team on the ESPN site and copy the address bar. Works for public leagues, and for private ones when you're logged in to ESPN in this browser.</p>
      ${impMsg()}
      ${L ? `<p class="sl-pick"><b>${esc(L.name)}</b> <span class="muted">· ${esc(describeLeague(L))}</span><br><span class="muted">Which team is yours?</span></p>
        <div class="sl-leagues">${L.teams.slice().sort((a, b) => (String(b.id) === imp.espn.hint) - (String(a.id) === imp.espn.hint)).map(x =>
          `<div class="sl-league${String(x.id) === imp.espn.hint ? " hint" : ""}"><span class="sl-av" aria-hidden="true">${esc(x.name.slice(0, 1).toUpperCase())}</span>
            <div class="meta"><b>${esc(x.name)}</b><small class="muted">${esc(x.owner || "")}${String(x.id) === imp.espn.hint ? " · from your link" : ""}</small></div>
            <button type="button" class="btn small ${String(x.id) === imp.espn.hint ? "primary" : ""}" data-action="impEspn" data-id="${x.id}">This is me</button></div>`).join("")}</div>` : ""}`;
  }
  if (t === "yahoo") {
    const c = imp.yahoo.config;
    if (c === undefined || c === null) { yahooConfig(); return `<p class="muted">Checking Yahoo…</p>`; }
    if (!c.configured) return `<p class="muted sl-note" style="margin:0">One-click Yahoo import is coming soon. For now, open your team on Yahoo, select and copy the roster, and use <button type="button" class="link-btn" data-action="impTab" data-tab="paste">Paste</button>.</p>`;
    const lg = imp.yahoo.leagues;
    return `<p class="sl-note" style="margin:0 0 10px">You'll log in on Yahoo's site and approve read-only access. We never see your Yahoo password, and nothing is posted or changed.</p>
      <button type="button" class="btn primary" data-action="yahooConnect" ${imp.busy ? "disabled" : ""}>${imp.busy ? "Reading your leagues…" : lg ? "Reconnect Yahoo" : "Connect Yahoo"}</button>
      ${impMsg()}
      ${lg && lg.length ? `<div class="sl-leagues">${lg.map(x => leagueRow(yahooInfo(x), "impYahoo", x.league_key)).join("")}
        ${signedIn() && lg.length > 1 ? `<button type="button" class="btn small" data-action="impYahooAll">Import all ${lg.length} leagues</button>` : ""}</div>` : ""}`;
  }
  const found = imp.paste.ids;
  return `<form id="impPaste" class="sl-form sl-paste" novalidate>
      <div class="field"><label for="pasteText">Paste your roster</label><textarea id="pasteText" rows="5" placeholder="Copy your roster page on Yahoo, NFL.com, CBS or anywhere else, and paste it here. Extra text is fine."></textarea></div>
      <button type="submit" class="btn primary">Find players</button></form>
    ${impMsg()}
    ${found ? found.length ? `<div class="sl-found"><p class="muted" style="margin:0">Found ${found.length} player${found.length === 1 ? "" : "s"}. Tap one to remove it.</p>
        <div class="roster-chips">${found.map(id => byId.get(id)).filter(Boolean).map(p => `<button type="button" class="chip" data-action="pasteDrop" data-id="${esc(p.id)}">${esc(p.name)} <small>${p.pos}</small> ×</button>`).join("")}</div>
        <div class="sl-paste-actions"><button type="button" class="btn primary" data-action="pasteUse">${signedIn() && activeTeam() ? "Replace current team" : "Use these players"}</button>
        ${signedIn() ? `<button type="button" class="btn" data-action="pasteNew">Save as a new team</button>` : ""}</div></div>`
      : `<p class="auth-msg bad">We didn't recognize any player names in that text. Copy the roster part of the page, with full names.</p>` : ""}`;
}
function impMsg() { return imp.error ? `<p class="auth-msg bad" role="alert">${esc(imp.error)}</p>` : ""; }
function importBox(where) {
  const L = linkedLeague(), key = L && `${L.provider}:${L.league_id}`;
  const linked = L && where === "my-team" ? `<div class="sl-linked"><span class="badge prov ${L.provider}">${PROVIDERS[L.provider]}</span>
      <span>${L.provider === "yahoo" ? "Imported from" : "Synced with"} <b>${esc(L.name)}</b>${L.synced ? ` <span class="muted">· ${esc(timeAgo(new Date(L.synced).toISOString()))}</span>` : ""}</span>
      ${L.provider === "yahoo" ? `<button type="button" class="btn small" data-action="yahooConnect">Update from Yahoo</button>`
        : `<button type="button" class="btn small" data-action="leagueSync" ${imp.syncing.has(key) ? "disabled" : ""}>${imp.syncing.has(key) ? "Syncing…" : "Sync now"}</button>`}
      <button type="button" class="link-btn" data-action="leagueUnlink">Unlink</button>
      <small class="muted sl-hint">${L.provider === "yahoo" ? "Made roster moves on Yahoo? Tap Update to bring them in." : `Roster moves in ${PROVIDERS[L.provider]} show up here automatically.`} To edit by hand, unlink first.</small></div>` : "";
  const open = where === "account" || !L || imp.open || imp.error || imp.busy || imp.sleeper.leagues || imp.espn.league || imp.yahoo.leagues || imp.paste.ids;
  const tabs = [["sleeper", "Sleeper"], ["espn", "ESPN"], ["yahoo", "Yahoo"], ["paste", "Paste"]];
  return `<div class="panel panel-pad sl-box">
    ${linked}
    <details class="sl-details"${open ? " open" : ""}><summary><span class="sl-logo" aria-hidden="true">⇣</span> ${L && where === "my-team" ? "Import another league" : "Import your team"}</summary>
      <div class="seg seg-wrap imp-tabs" role="tablist" aria-label="Where your league is">${tabs.map(([k, v]) => `<button type="button" role="tab" aria-selected="${imp.tab === k}" data-action="impTab" data-tab="${k}">${v}</button>`).join("")}</div>
      <div class="imp-body">${importTab()}</div>
      ${!signedIn() && sb && imp.tab !== "paste" ? `<p class="muted sl-note">Importing replaces the roster saved in this browser. <a href="#signup">Create a free account</a> to keep every league as its own team and sync them automatically.</p>` : ""}
    </details></div>`;
}
document.addEventListener("toggle", e => { if (e.target.classList && e.target.classList.contains("sl-details")) imp.open = e.target.open; }, true);
function onImportSubmit(e) {
  const id = e.target.id;
  if (id === "impSleeper") sleeperFind($("#slUser").value);
  else if (id === "impEspn") espnFind($("#esLeague").value);
  else if (id === "impPaste") { imp.error = ""; imp.paste.ids = pasteFind($("#pasteText").value); render(); }
}
function providerBadge(t) { const l = teamLink(t); return l ? ` · <span class="badge prov ${l.provider}">${PROVIDERS[l.provider]}</span>` : ""; }

// ---- Trade Analyzer: a league-mate's roster
async function loadLeagueData(L) {
  const key = `${L.provider}:${L.league_id}`;
  if (imp.leagueData.has(key)) return;
  imp.leagueData.set(key, null);
  try {
    if (L.provider === "sleeper") {
      const [rosters, users] = await Promise.all([getJSON(`${SLEEPER}/league/${L.league_id}/rosters`), getJSON(`${SLEEPER}/league/${L.league_id}/users`)]);
      const names = new Map((users || []).map(u => [u.user_id, String((u.metadata && u.metadata.team_name) || u.display_name || "").trim() || "Team"]));
      imp.leagueData.set(key, (rosters || []).map(r => ({ team_id: String(r.roster_id), name: names.get(r.owner_id) || `Team ${r.roster_id}`, ids: slMatch(r.players).ids })));
    } else if (L.provider === "espn") await fetchLinkedRoster(L);
    else imp.leagueData.set(key, []);
  } catch (e) { imp.leagueData.set(key, []); }
  if (state.page === "trade") render();
}
function partnerChips(t) {
  const L = linkedLeague();
  if (!L) return "";
  const key = `${L.provider}:${L.league_id}`, data = imp.leagueData.get(key);
  if (data === undefined) {
    if (L.provider === "yahoo") {
      const saved = (store.get("tsm-yahoo-leagues", {}) || {})[L.league_id];
      if (!saved) return "";
      imp.leagueData.set(key, saved); return partnerChips(t);
    }
    loadLeagueData(L); return `<p class="muted roster-chips">Loading your league…</p>`;
  }
  if (!data || !data.length) return "";
  const others = data.filter(r => String(r.team_id) !== String(L.team_id) && r.ids.length);
  const pick = others.find(r => String(r.team_id) === String(store.get("tsm-trade-partner", ""))) || null;
  return `<div class="field sl-partner"><label for="tradePartner">Trade partner in ${esc(L.name)}</label>
      <select id="tradePartner"><option value="">Pick a team…</option>${others.map(r => `<option value="${esc(r.team_id)}"${pick && pick.team_id === r.team_id ? " selected" : ""}>${esc(r.name)}</option>`).join("")}</select></div>
    ${pick ? `<div class="roster-chips"><span class="muted">From ${esc(pick.name)}:</span>${pick.ids.map(id => byId.get(id)).filter(p => p && !t.get.includes(p.id))
      .sort((a, b) => b.ppg.ppr - a.ppg.ppr).slice(0, 18).map(p => `<button type="button" class="chip" data-action="tadd" data-side="get" data-id="${esc(p.id)}">${esc(lastName(p.name))} <small>${p.pos}</small></button>`).join("")}</div>` : ""}`;
}

async function runImport(el, build) {
  el.disabled = true; el.textContent = "Importing…";
  try { await finishImport(await build()); } catch (e) { toast(impError(e), "bad"); render(); }
}
async function importAll(el, infos) {
  el.disabled = true; el.textContent = "Importing…";
  let n = 0;
  for (const get of infos) { try { const L = await get(); await saveImported(L, { keepActive: n > 0 }); if (!n) await applyLeagueSettings(L); n++; } catch (e) { toast(impError(e), "bad"); } }
  toast(`Imported ${n} league${n === 1 ? "" : "s"}. Switch between them on My Team.`);
  imp.sleeper.leagues = null; imp.yahoo.leagues = null; imp.open = false; navigate("my-team"); render();
}
Object.assign(ACTIONS, {
  impTab: el => { imp.open = true; imp.tab = el.dataset.tab; imp.error = ""; store.set("tsm-imp-tab", imp.tab); render(); },
  impSleeper: el => { const lg = (imp.sleeper.leagues || []).find(x => x.league_id === el.dataset.id); if (lg) runImport(el, () => sleeperImport(lg)); },
  impSleeperAll: el => importAll(el, (imp.sleeper.leagues || []).map(lg => () => sleeperImport(lg))),
  impEspn: el => {
    const L = imp.espn.league; const t = L && L.teams.find(x => String(x.id) === el.dataset.id); if (!t) return;
    runImport(el, async () => ({ ...L, team_id: t.id, ...esMatch(t.entries) }));
  },
  impYahoo: el => { const lg = (imp.yahoo.leagues || []).find(x => x.league_key === el.dataset.id); if (lg) runImport(el, async () => yahooInfo(lg)); },
  impYahooAll: el => importAll(el, (imp.yahoo.leagues || []).map(lg => async () => yahooInfo(lg))),
  yahooConnect: async () => { await yahooConfig(); yahooConnect(); },
  pasteDrop: el => { imp.paste.ids = (imp.paste.ids || []).filter(id => id !== el.dataset.id); render(); },
  pasteUse: async () => {
    const ids = imp.paste.ids || []; if (!ids.length) return;
    const L = linkedLeague();
    if (L && L.team) await ACTIONS.leagueUnlink(true); else if (!signedIn()) store.set("tsm-link", null);
    await setRosterIds(ids); imp.paste.ids = null; toast(`Added ${ids.length} players`); navigate("my-team"); render();
  },
  pasteNew: () => inlinePrompt("Name this team", `Team ${account.teams.length + 1}`, async name => {
    await createTeam(name, imp.paste.ids || []); imp.paste.ids = null; navigate("my-team"); render();
  }),
  leagueSync: () => leagueSync(true),
  leagueUnlink: async quiet => {
    const L = linkedLeague(); if (!L) return;
    if (L.team) {
      const patch = { provider: null, provider_league_id: null, provider_team_id: null, sleeper_league_id: null, sleeper_roster_id: null };
      const { error } = await sb.from("teams").update(patch).eq("id", L.team.id);
      if (error) return toast(friendlyError(error), "bad");
      Object.assign(L.team, patch);
    } else { store.set("tsm-link", null); store.set("tsm-sleeper", null); }
    if (quiet !== true) { toast(`Unlinked from ${PROVIDERS[L.provider]}. The roster stays, and you can edit it by hand.`); render(); }
  },
});

// ---------------------------------------------------------------- saved data helpers
function activeTeam() { return account.teams.find(t => t.id === account.activeTeamId) || account.teams[0] || null; }
let teamSaveTimer = 0;
function saveTeamSoon(team) {
  clearTimeout(teamSaveTimer);
  teamSaveTimer = setTimeout(async () => {
    const { error } = await sb.from("teams").update({ player_ids: team.player_ids, lineup_format: team.lineup_format, name: team.name }).eq("id", team.id);
    if (error) toast("Couldn't save your team: " + friendlyError(error), "bad"); else toast("Team saved");
  }, 400);
}
async function createTeam(name, ids = [], fmt = "standard", quiet = false) {
  const { data, error } = await sb.from("teams").insert({ name, player_ids: ids, lineup_format: fmt }).select().single();
  if (error) { toast(friendlyError(error), "bad"); return null; }
  account.teams.push(data);
  await setActiveTeam(data.id, true);
  if (!quiet) toast(`Created “${name}”`);
  return data;
}
async function setActiveTeam(id, quiet) {
  account.activeTeamId = id;
  if (account.profile) account.profile.active_team_id = id;
  await sb.from("profiles").update({ active_team_id: id }).eq("id", account.user.id);
  if (!quiet) render();
}
async function saveProfile(patch, msg = "Saved") {
  Object.assign(account.profile, patch);
  const { error } = await sb.from("profiles").update(patch).eq("id", account.user.id);
  if (error) toast(friendlyError(error), "bad"); else if (msg) toast(msg);
}
async function toggleWatch(id) {
  if (!signedIn()) { toast("Log in to keep a watchlist"); navigate("login"); return; }
  if (account.watch.has(id)) {
    account.watch.delete(id);
    const { error } = await sb.from("watchlist").delete().eq("player_id", id);
    if (error) { account.watch.add(id); toast(friendlyError(error), "bad"); } else toast("Removed from watchlist");
  } else {
    account.watch.add(id);
    const { error } = await sb.from("watchlist").insert({ player_id: id });
    if (error) { account.watch.delete(id); toast(friendlyError(error), "bad"); } else toast("Added to watchlist");
  }
  render();
}

// League settings shape the Trade Analyzer's replacement levels.
function leagueSettings() {
  if (account.profile) return { size: account.profile.league_size || 12, sf: !!account.profile.superflex };
  const l = store.get("tsm-league", null);
  return l ? { size: l.size || 12, sf: !!l.sf } : { size: 12, sf: false };
}
function replRank(pos) {
  const { size, sf } = leagueSettings();
  return { QB: sf ? size * 2 + 1 : size + 1, RB: Math.round(size * 2.5), WR: size * 3, TE: size + 1 }[pos];
}
function clearSettingsCaches() { replCache.clear(); }

// ---------------------------------------------------------------- auth pages
function authShell(title, lede, body, foot, withPro) {
  return `<section class="auth-wrap"><div class="panel auth-card">
    <div class="eyebrow">The Sports Mattress</div><h1>${title}</h1>${lede ? `<p class="lede">${lede}</p>` : ""}
    ${body}${foot ? `<div class="auth-foot">${foot}</div>` : ""}</div>
    <aside class="auth-side"><h2>Free account perks</h2><ul>
      <li><b>Save your teams</b> for every league and get the best lineup each week.</li>
      <li><b>Save trades</b> from the Trade Analyzer and come back to them.</li>
      <li><b>Watchlist</b> players and see their matchups on the home page.</li>
      <li><b>Your settings everywhere</b>: scoring format and league size on any device.</li>
      <li><b>5 free looks</b> at today's Sports Betting picks.</li></ul>
      ${withPro ? `<div class="auth-pro"><h2><span class="pro-badge">PRO</span> Pro account perks</h2><ul>
        ${PRO_PERKS.map(([t, d]) => `<li><b>${esc(t)}</b>: ${esc(d.charAt(0).toLowerCase() + d.slice(1))}</li>`).join("")}</ul>
        <p class="auth-pro-price">$10/month or $90/year · cancel anytime</p>
        <a class="btn small auth-pro-btn" href="#pro">See Pro</a></div>` : ""}</aside></section>`;
}
const noAuth = () => `<p class="auth-msg bad">Accounts aren't available right now. Please try again later.</p>`;
function renderLogin() {
  if (signedIn()) { navigate("account"); return; }
  $("#page").innerHTML = authShell("Log in", "Welcome back. Your teams, trades and watchlist are waiting.",
    sb ? `<form class="auth-form" id="loginForm" novalidate>
      <div class="field"><label for="liEmail">Email</label><input id="liEmail" type="email" autocomplete="email" required></div>
      <div class="field"><label for="liPass">Password</label><input id="liPass" type="password" autocomplete="current-password" required></div>
      <p class="auth-msg" id="authMsg" role="alert"></p>
      <button type="submit" class="btn primary wide">Log in</button>
      <a class="auth-link" href="#forgot">Forgot your password?</a></form>` : noAuth(),
    `New here? <a href="#signup">Create a free account</a>`, true);
}
function renderSignup() {
  if (signedIn()) { navigate("account"); return; }
  $("#page").innerHTML = authShell("Create your account", "Free. Save your teams, trades and watchlist, and stay logged in on this device.",
    sb ? `<form class="auth-form" id="signupForm" novalidate>
      <div class="field"><label for="suName">Display name</label><input id="suName" type="text" maxlength="40" autocomplete="nickname" placeholder="What should we call you?"></div>
      <div class="field"><label for="suEmail">Email</label><input id="suEmail" type="email" autocomplete="email" required></div>
      <div class="field"><label for="suPass">Password</label><input id="suPass" type="password" autocomplete="new-password" minlength="${MIN_PASSWORD}" required><small class="muted">At least ${MIN_PASSWORD} characters.</small></div>
      <p class="auth-msg" id="authMsg" role="alert"></p>
      <button type="submit" class="btn primary wide">Create account</button>
      <p class="muted" style="margin:0;font-size:12px">By creating an account you agree to the <a href="#terms">Terms of Use</a> and <a href="#privacy">Privacy</a> policy.</p></form>` : noAuth(),
    `Already have an account? <a href="#login">Log in</a>`, true);
}
function renderForgot() {
  $("#page").innerHTML = authShell("Reset your password", "Enter your email and we'll send you a link to set a new password.",
    sb ? `<form class="auth-form" id="forgotForm" novalidate>
      <div class="field"><label for="fgEmail">Email</label><input id="fgEmail" type="email" autocomplete="email" required></div>
      <p class="auth-msg" id="authMsg" role="alert"></p>
      <button type="submit" class="btn primary wide">Send reset link</button></form>` : noAuth(),
    `Remembered it? <a href="#login">Log in</a>`);
}
function renderReset() {
  $("#page").innerHTML = authShell("Set a new password", signedIn() ? "Choose a new password for your account." : "Open the reset link from your email to set a new password.",
    signedIn() ? `<form class="auth-form" id="resetForm" novalidate>
      <div class="field"><label for="rsPass">New password</label><input id="rsPass" type="password" autocomplete="new-password" minlength="${MIN_PASSWORD}" required><small class="muted">At least ${MIN_PASSWORD} characters.</small></div>
      <p class="auth-msg" id="authMsg" role="alert"></p>
      <button type="submit" class="btn primary wide">Save new password</button></form>` : "",
    `<a href="#login">Back to log in</a>`);
}

async function onAuthSubmit(e) {
  const f = e.target, msg = $("#authMsg");
  if (!f.matches || !f.matches(".auth-form")) return;
  e.preventDefault();
  const btn = f.querySelector("button[type=submit]"), say = (t, ok) => { msg.textContent = t; msg.className = "auth-msg" + (ok ? " ok" : " bad"); };
  const val = id => (document.getElementById(id) || {}).value || "";
  btn.disabled = true;
  try {
    if (f.id === "loginForm") {
      if (!val("liEmail") || !val("liPass")) return say("Enter your email and password.");
      const { error } = await sb.auth.signInWithPassword({ email: val("liEmail").trim(), password: val("liPass") });
      if (error) return say(friendlyError(error));
      toast("Welcome back!"); navigate(takeReturn() || "my-team");
    } else if (f.id === "signupForm") {
      if (!/^\S+@\S+\.\S+$/.test(val("suEmail").trim())) return say("Enter a valid email address.");
      if (val("suPass").length < MIN_PASSWORD) return say(`Use a password of at least ${MIN_PASSWORD} characters.`);
      const { data, error } = await sb.auth.signUp({
        email: val("suEmail").trim(), password: val("suPass"),
        options: { data: { display_name: val("suName").trim() || undefined }, emailRedirectTo: SB_CFG.site || location.href.split("#")[0] },
      });
      if (error) return say(friendlyError(error));
      if (data.session) { toast("Account created. You're logged in!"); navigate(takeReturn() || "my-team"); }
      else if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) say("There's already an account with that email. Log in instead, or reset your password.");
      else say("Almost done: check your email and click the confirmation link, then log in.", true);
    } else if (f.id === "forgotForm") {
      if (!/^\S+@\S+\.\S+$/.test(val("fgEmail").trim())) return say("Enter a valid email address.");
      const { error } = await sb.auth.resetPasswordForEmail(val("fgEmail").trim(), { redirectTo: SB_CFG.site || location.href.split("#")[0] });
      if (error) return say(friendlyError(error));
      say("If there's an account with that email, a reset link is on its way.", true);
    } else if (f.id === "resetForm") {
      if (val("rsPass").length < MIN_PASSWORD) return say(`Use a password of at least ${MIN_PASSWORD} characters.`);
      const { error } = await sb.auth.updateUser({ password: val("rsPass") });
      if (error) return say(friendlyError(error));
      account.recovery = false; toast("Password updated"); navigate("account");
    } else if (f.id === "deleteForm") {
      if (val("delConfirm").trim().toUpperCase() !== "DELETE") return say("Type DELETE to confirm.");
      const { error } = await sb.rpc("delete_my_account");
      if (error) return say(friendlyError(error));
      await sb.auth.signOut({ scope: "local" });
      store.set("tsm-roster", null);
      toast("Your account was deleted."); navigate("home");
    }
  } finally { btn.disabled = false; }
}

// ---------------------------------------------------------------- account page
function renderAccount() {
  if (!sb) { $("#page").innerHTML = noAuth(); return; }
  if (!account.ready) { $("#page").innerHTML = `<p class="loading">Loading your account…</p>`; return; }
  if (!signedIn()) { navigate("login"); return; }
  if (!account.loaded) { $("#page").innerHTML = `<p class="loading">Loading your account…</p>`; return; }
  const pr = account.profile, ls = leagueSettings();
  const teamRows = account.teams.map(t => `<div class="list-row">
      <div><b>${esc(t.name)}</b>${t.id === account.activeTeamId ? ` <span class="badge ok">Active</span>` : ""}<small class="muted" style="display:block">${t.player_ids.length} players · ${esc(slotSet(t.lineup_format).label)}${providerBadge(t)}</small></div>
      <div class="row-actions"><button type="button" class="btn small" data-action="acctOpenTeam" data-id="${t.id}">Open</button>
        <button type="button" class="btn small" data-action="teamDelete" data-id="${t.id}">Delete</button></div></div>`).join("");
  const tradeRows = account.trades.map(t => `<div class="list-row">
      <div><b>${esc(t.name)}</b><small class="muted" style="display:block">${esc(t.give.map(id => (byId.get(id) || {}).name || "?").join(", "))} for ${esc(t.get.map(id => (byId.get(id) || {}).name || "?").join(", "))}</small></div>
      <div class="row-actions"><button type="button" class="btn small" data-action="tradeLoad" data-id="${t.id}">Open</button>
        <button type="button" class="btn small" data-action="tradeDelete" data-id="${t.id}">Delete</button></div></div>`).join("");
  const watchRows = [...account.watch].map(id => byId.get(id)).filter(Boolean).map(p => `<div class="list-row">
      <div class="pcell">${avatar(p)}<span class="meta">${plink(p)} ${injBadge(p)}<small>${p.pos} · ${esc(p.team)} · ${esc(oppText(p))}</small></span></div>
      <div class="row-actions"><button type="button" class="btn small" data-action="watch" data-id="${esc(p.id)}">Remove</button></div></div>`).join("");
  $("#page").innerHTML = `
    ${pageHead("Your account", `Hi, ${esc(displayName())}`, `Signed in as ${esc(account.user.email)}.`)}
    <section class="grid-2" style="align-items:start">
      <div class="section">
        <div class="section-head"><h2>Profile and settings</h2></div>
        <form class="panel panel-pad settings-form" id="settingsForm">
          <div class="field"><label for="stName">Display name</label><input id="stName" type="text" maxlength="40" value="${esc(pr.display_name || "")}"></div>
          <div class="field"><label for="stScoring">Default scoring</label><select id="stScoring">${Object.entries(D.formats).map(([k, v]) => `<option value="${k}"${k === pr.scoring ? " selected" : ""}>${v}</option>`).join("")}</select></div>
          <div class="field-row">
            <div class="field"><label for="stSize">League size</label><select id="stSize">${[8, 10, 12, 14, 16].map(n => `<option value="${n}"${n === ls.size ? " selected" : ""}>${n} teams</option>`).join("")}</select></div>
            <div class="field"><label for="stSf">Quarterbacks</label><select id="stSf"><option value="0"${ls.sf ? "" : " selected"}>1 QB</option><option value="1"${ls.sf ? " selected" : ""}>Superflex / 2 QB</option></select></div>
          </div>
          <p class="muted" style="margin:0;font-size:12px">League size and quarterbacks set how the Trade Analyzer values each position.</p>
          <button type="submit" class="btn primary">Save settings</button>
        </form>
        <div class="section-head"><h2>Sports Mattress Pro</h2></div>
        <div class="panel panel-pad pro-acct">${isPro()
          ? `<span class="pro-badge">PRO</span><div><b>You're Pro</b><small class="muted">${esc(proStatusLine())}</small></div>${pro.sub ? `<button type="button" class="btn small" data-action="proPortal">Manage or cancel</button>` : ""}`
          : `<div><b>Free account</b><small class="muted">Upgrade for sports betting picks, your Pro team dashboard, preseason draft kits and no ads.</small></div><a class="btn small primary" href="#pro">See Pro</a>`}</div>
        <div class="section-head"><h2>Connected accounts</h2></div>
        ${importBox("account")}
        <div class="section-head"><h2>Account</h2></div>
        <div class="panel panel-pad acct-actions">
          ${account.isAdmin ? `<a class="btn primary" href="#moderate">Review submissions${blog.pending ? ` (${blog.pending})` : ""}</a>` : ""}
          <a class="btn" href="#write">Your threads</a>
          <a class="btn" href="#reset">Change password</a>
          <button type="button" class="btn" data-action="logout">Log out</button>
          <details class="danger"><summary>Delete account</summary>
            <form class="auth-form" id="deleteForm" novalidate><p class="muted" style="margin:0;font-size:13px">This permanently deletes your account, teams, trades and watchlist. Type <b>DELETE</b> to confirm.</p>
              <input id="delConfirm" type="text" autocomplete="off"><p class="auth-msg" id="authMsg" role="alert"></p>
              <button type="submit" class="btn danger-btn">Delete my account</button></form></details>
        </div>
      </div>
      <div class="section">
        <div class="section-head"><h2>Your teams</h2><button type="button" class="btn small" data-action="teamNew">New team</button></div>
        <div class="panel list">${teamRows || `<p class="empty">No teams yet. <a href="#my-team">Build one on My Team</a>.</p>`}</div>
        <div class="section-head"><h2>Saved trades</h2><a href="#trade">Trade Analyzer →</a></div>
        <div class="panel list">${tradeRows || `<p class="empty">No saved trades. Use <b>Save trade</b> on the Trade Analyzer.</p>`}</div>
        <div class="section-head"><h2>Watchlist</h2></div>
        <div class="panel list">${watchRows || `<p class="empty">Nobody yet. Open any player and tap <b>☆ Watch</b>.</p>`}</div>
      </div>
    </section>`;
}
async function onSettingsSubmit(e) {
  if (e.target.id !== "settingsForm") return;
  e.preventDefault();
  const patch = {
    display_name: $("#stName").value.trim().slice(0, 40) || null,
    scoring: $("#stScoring").value, league_size: Number($("#stSize").value), superflex: $("#stSf").value === "1",
  };
  await saveProfile(patch, "Settings saved");
  state.fmt = patch.scoring; store.set("tsm-fmt", state.fmt); clearSettingsCaches(); renderAcct(); render();
}

// ---------------------------------------------------------------- my team (signed in)
function teamSwitcher() {
  const t = activeTeam();
  return `<div class="panel panel-pad team-bar">
    <div class="field"><label for="teamPick">Team</label><select id="teamPick">${account.teams.map(x => `<option value="${x.id}"${t && x.id === t.id ? " selected" : ""}>${esc(x.name)}</option>`).join("")}</select></div>
    <div class="team-bar-actions">
      <button type="button" class="btn small" data-action="teamNew">New team</button>
      ${t ? `<button type="button" class="btn small" data-action="teamRename">Rename</button><button type="button" class="btn small" data-action="teamDelete" data-id="${t.id}">Delete</button>` : ""}
    </div>
    <span class="muted team-saved">Saved to your account</span>
  </div>`;
}
function inlinePrompt(label, value, onSave) {
  // In-page prompt (browser prompt() is unreliable in embedded views).
  const box = document.createElement("form");
  box.className = "panel panel-pad inline-prompt";
  box.innerHTML = `<label for="ipVal">${esc(label)}</label><div class="pro-code-row"><input id="ipVal" type="text" maxlength="40" value="${esc(value || "")}"><button type="submit" class="btn primary">Save</button><button type="button" class="btn" data-cancel>Cancel</button></div>`;
  $("#page").prepend(box);
  const inp = box.querySelector("input"); inp.focus(); inp.select();
  box.addEventListener("submit", ev => { ev.preventDefault(); ev.stopPropagation(); const v = inp.value.trim(); if (v) { box.remove(); onSave(v); } });
  box.querySelector("[data-cancel]").addEventListener("click", ev => { ev.stopPropagation(); box.remove(); });
  window.scrollTo({ top: 0, behavior: "smooth" });
}

Object.assign(ACTIONS, {
  logout: async () => { await sb.auth.signOut(); toast("Logged out"); navigate("home"); },
  watch: el => toggleWatch(el.dataset.id),
  teamNew: () => inlinePrompt("Name your new team", `Team ${account.teams.length + 1}`, async name => { await createTeam(name); navigate("my-team"); render(); }),
  teamRename: () => { const t = activeTeam(); if (t) inlinePrompt("Rename team", t.name, name => { t.name = name; saveTeamSoon(t); render(); }); },
  teamDelete: async el => {
    const t = account.teams.find(x => x.id === el.dataset.id); if (!t) return;
    if (el.dataset.sure !== "1") { el.dataset.sure = "1"; el.textContent = "Tap again to delete"; setTimeout(() => { if (el.isConnected) { el.dataset.sure = ""; el.textContent = "Delete"; } }, 3000); return; }
    const { error } = await sb.from("teams").delete().eq("id", t.id);
    if (error) return toast(friendlyError(error), "bad");
    account.teams = account.teams.filter(x => x.id !== t.id);
    if (account.activeTeamId === t.id) await setActiveTeam(account.teams[0] ? account.teams[0].id : null, true);
    toast(`Deleted “${t.name}”`); render();
  },
  acctOpenTeam: async el => { await setActiveTeam(el.dataset.id, true); navigate("my-team"); },
  tradeSave: () => {
    if (!signedIn()) { toast("Log in to save trades"); navigate("login"); return; }
    const t = tradeState(), nm = ids => ids.map(id => lastName((byId.get(id) || { name: "?" }).name)).join(" + ");
    inlinePrompt("Name this trade", `${nm(t.give)} for ${nm(t.get)}`.slice(0, 60), async name => {
      const { data, error } = await sb.from("saved_trades").insert({ name, give: t.give, get: t.get }).select().single();
      if (error) return toast(friendlyError(error), "bad");
      account.trades.unshift(data); toast("Trade saved"); render();
    });
  },
  tradeLoad: el => { const t = account.trades.find(x => x.id === el.dataset.id); if (!t) return; store.set("tsm-trade", { give: t.give, get: t.get }); navigate("trade"); render(); },
  tradeDelete: async el => {
    const { error } = await sb.from("saved_trades").delete().eq("id", el.dataset.id);
    if (error) return toast(friendlyError(error), "bad");
    account.trades = account.trades.filter(x => x.id !== el.dataset.id); toast("Trade deleted"); render();
  },
});
// ================================================================== BLOG
// Forum: threads (articles, stats, advice) and replies in Supabase. Anyone can read published ones; any member can
// write, and new threads, edits and replies wait for an admin's approval (enforced by the database, not just here).
const blog = { posts: null, current: null, editing: null, list: null, preview: false, kind: "all", replies: null, queue: null, pending: 0 };
const KINDS = { article: "Article", stats: "Stats", advice: "Advice" };
const KIND_HINT = {
  article: "Analysis, rankings, a take you want to share.",
  stats: "Numbers and tables. Markdown tables work: | Player | Targets |",
  advice: "Ask the community: start/sit, trades, waivers, keepers.",
};
const STATUS_LABEL = { draft: ["Draft", "mid"], pending: ["Waiting for approval", "q"], published: ["Published", "ok"], rejected: ["Not approved", "out"] };

function timeAgo(iso) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}
function fmtDate(iso) { return iso ? new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }) : ""; }
function slugify(t) { return String(t || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80).replace(/-+$/, ""); }
function postPath(slug) { return CLEAN ? `/forum/${slug}/` : "#forum"; }
// Markdown -> safe HTML. Raw HTML is escaped; DOMPurify removes anything unsafe that's left.
// Links in members' posts get rel="ugc nofollow" (what search engines ask for user-written content).
function mdToHtml(md, ugc) {
  if (!window.marked || !window.DOMPurify) { loadMd(); return `<p>${esc(md || "")}</p>`; }
  const html = window.marked.parse(String(md || "").replace(/&/g, "&amp;").replace(/</g, "&lt;"), { gfm: true, breaks: true });
  const clean = window.DOMPurify.sanitize(html, { USE_PROFILES: { html: true } });
  return ugc ? clean.replace(/rel="noopener"/g, 'rel="noopener ugc nofollow"') : clean;
}
// marked + DOMPurify are only needed for forum threads, replies and the editor, so they load on demand.
let mdLoading = null;
function loadMd() {
  if (window.marked && window.DOMPurify) return Promise.resolve();
  if (mdLoading) return mdLoading;
  const add = src => new Promise((ok, no) => { const el = document.createElement("script"); el.src = BASE + src; el.onload = ok; el.onerror = no; document.head.appendChild(el); });
  mdLoading = Promise.all([add("assets/vendor/marked-18.2.0.js"), add("assets/vendor/purify-3.4.17.js")]).then(() => {
    window.DOMPurify.addHook("afterSanitizeAttributes", n => {
      if (n.tagName === "A" && /^https?:/i.test(n.getAttribute("href") || "")) { n.setAttribute("target", "_blank"); n.setAttribute("rel", "noopener"); }
      if (n.tagName === "IMG") { n.setAttribute("loading", "lazy"); if (!n.getAttribute("alt")) n.setAttribute("alt", ""); }
    });
    if (["post", "write", "moderate"].includes(state.page)) render();
  }).catch(() => { mdLoading = null; });
  return mdLoading;
}
const isStaff = p => !p.author_name || p.author_name === "The Sports Mattress";

// Supabase reads that the page waits on give up after a few seconds (then the built copy is used).
const within = (promise, ms = 5000) => Promise.race([promise, new Promise((_, no) => setTimeout(() => no(new Error("timeout")), ms))]);
async function loadPosts(force) {
  if (blog.posts && !force) return blog.posts;
  blog.posts = (D.posts || []).slice();
  if (sb) {
    try {
      const { data, error } = await within(sb.from("posts").select("id,slug,title,excerpt,cover_url,tags,author_name,published_at,updated_at,status,kind,reply_count")
        .eq("status", "published").order("published_at", { ascending: false }).limit(300));
      if (!error && data) blog.posts = data;
    } catch (e) { /* Supabase unreachable: keep the copy built into data.json */ }
  }
  return blog.posts;
}
function kindTag(k) { return `<span class="tag kind-${esc(k || "article")}">${esc(KINDS[k] || "Article")}</span>`; }
function postCard(p, big) {
  return `<a class="panel post-card${big ? " big" : ""}" href="${postPath(p.slug)}" data-post="${esc(p.slug)}">
    ${p.cover_url ? `<span class="post-cover" style="background-image:url('${esc(p.cover_url)}')" role="img" aria-label=""></span>` : `<span class="post-cover blank" aria-hidden="true"></span>`}
    <span class="post-card-body"><span class="post-meta">${kindTag(p.kind)} ${esc(fmtDate(p.published_at))}${p.author_name ? ` · ${esc(p.author_name)}` : ""}</span>
      <span class="post-card-title">${esc(p.title)}</span>${p.excerpt ? `<span class="post-card-ex">${esc(p.excerpt)}</span>` : ""}</span></a>`;
}
function threadRow(p) {
  return `<a class="thread-row" href="${postPath(p.slug)}">
    <span class="thread-main">${kindTag(p.kind)}<b>${esc(p.title)}</b>${p.excerpt ? `<small class="muted">${esc(p.excerpt)}</small>` : ""}</span>
    <span class="thread-meta"><span>${esc(p.author_name || "The Sports Mattress")}</span><span>${esc(timeAgo(p.published_at))}</span>
      <span class="thread-replies" title="Replies">💬 ${p.reply_count || 0}</span></span></a>`;
}
function startThreadBtn(cls = "btn primary") {
  return `<a class="${cls}" href="#write" data-action="newPost">Start a thread</a>`;
}

// ---------------------------------------------------------------- forum index + thread
function renderBlog() {
  const k = blog.kind;
  $("#page").innerHTML = `
    <div class="pro-head">${pageHead("Forum", "The Sports Mattress forum", "Articles, stats and start/sit questions from fantasy managers. Every post is reviewed before it goes up.")}
      <div class="row-actions">${account.isAdmin ? `<a class="btn" href="#moderate">Review${blog.pending ? ` (${blog.pending})` : ""}</a>` : ""}${startThreadBtn()}</div></div>
    <div class="seg seg-wrap forum-filter" role="group" aria-label="Show">${[["all", "All"], ["article", "Articles"], ["stats", "Stats"], ["advice", "Advice"]].map(([v, l]) =>
      `<button type="button" data-action="forumKind" data-k="${v}" aria-pressed="${k === v}">${l}</button>`).join("")}</div>
    <div id="blogList"><p class="loading">Loading threads…</p></div>`;
  loadPosts().then(posts => {
    const box = $("#blogList"); if (!box || state.page !== "forum") return;
    const list = posts.filter(p => k === "all" || (p.kind || "article") === k);
    box.innerHTML = list.length ? `<div class="panel thread-list">${list.map(threadRow).join("")}</div>`
      : `<div class="panel panel-pad empty">No ${k === "all" ? "threads" : KINDS[k].toLowerCase() + " threads"} yet. ${signedIn() ? `<a href="#write" data-action="newPost">Start the first one</a>.` : `<a href="#signup">Create a free account</a> to post.`}</div>`;
    cleanLinks(box);
  });
}

// Show the copy built into the page right away, then refresh from the database only if something changed
// (or the reader is signed in, so their own Edit buttons and pending replies show).
async function renderPost() {
  const slug = state.slug;
  const built = (D.posts || []).find(p => p.slug === slug) || null;
  if (built) drawPost({ status: "published", ...built }); else $("#page").innerHTML = `<p class="loading">Loading thread…</p>`;
  let fresh = null;
  if (sb) {
    try { const { data } = await within(sb.from("posts").select("*").eq("slug", slug).maybeSingle()); fresh = data; }
    catch (e) { /* keep the built copy */ }
  }
  if (state.page !== "post" || state.slug !== slug) return;
  if (fresh && (!built || signedIn() || fresh.updated_at !== built.updated_at || fresh.status !== "published" || fresh.reply_count !== built.reply_count)) return drawPost(fresh);
  if (!fresh && !built) renderNotFound();
}
async function drawPost(post) {
  const slug = post.slug;
  blog.current = post;
  document.title = `${post.title} · The Sports Mattress`;
  const url = SITE + `forum/${post.slug}/`;
  const share = encodeURIComponent(url), text = encodeURIComponent(post.title);
  const mine = signedIn() && post.author_id === account.user.id;
  const st = STATUS_LABEL[post.status];
  $("#page").innerHTML = `
    <article class="post">
      ${post.status !== "published" ? `<div class="panel panel-pad off-note"><span class="badge ${st[1]}">${st[0]}</span> <span class="muted">${post.status === "pending" ? "Only you and the moderators can see this until it's approved." : post.status === "rejected" ? esc(post.review_note || "A moderator didn't approve this thread.") : "Only you can see this draft."}</span></div>` : ""}
      <a href="#forum" class="post-back">← Forum</a>
      <div class="post-kind">${kindTag(post.kind)}</div>
      <h1 class="post-title">${esc(post.title)}</h1>
      ${post.excerpt ? `<p class="post-dek">${esc(post.excerpt)}</p>` : ""}
      <div class="post-byline"><span>${esc(post.author_name || "The Sports Mattress")}</span><span>${esc(fmtDate(post.published_at || post.created_at))}</span>
        ${(post.tags || []).map(t => `<span class="tag mid">${esc(t)}</span>`).join("")}</div>
      ${post.cover_url ? `<img class="post-hero" src="${esc(post.cover_url)}" alt="">` : ""}
      <div class="post-body">${mdToHtml(post.body_md, !isStaff(post))}</div>
      <div class="post-share"><span class="muted">Share:</span>
        <a class="btn small" href="https://twitter.com/intent/tweet?url=${share}&text=${text}" target="_blank" rel="noopener">X / Twitter</a>
        <a class="btn small" href="https://www.facebook.com/sharer/sharer.php?u=${share}" target="_blank" rel="noopener">Facebook</a>
        <a class="btn small" href="https://www.reddit.com/submit?url=${share}&title=${text}" target="_blank" rel="noopener">Reddit</a>
        <button type="button" class="btn small" data-action="copyLink" data-url="${esc(url)}">Copy link</button>
        ${account.isAdmin || mine ? `<button type="button" class="btn small primary" data-action="editPost" data-id="${post.id}">Edit</button>` : ""}</div>
      ${newsletterBox("post")}
      ${post.status === "published" ? `<section class="replies" id="replies"><h2>Replies</h2><p class="loading">Loading replies…</p></section>` : ""}
      <section class="more-posts" id="morePosts" hidden></section>
    </article>`;
  cleanLinks($("#page"));
  if (post.status === "published") loadReplies(post);
  const others = (await loadPosts()).filter(p => p.slug !== slug).slice(0, 3);
  const box = $("#morePosts");
  if (box && others.length && state.slug === slug) {
    box.innerHTML = `<div class="section-head"><h2>More threads</h2><a href="#forum">All threads →</a></div><div class="post-grid">${others.map(p => postCard(p)).join("")}</div>`;
    box.hidden = false;
    cleanLinks(box);
  }
}
async function loadReplies(post) {
  let list = (D.replies || {})[post.id] || [];
  if (sb) {
    try {
      const { data, error } = await within(sb.from("post_replies").select("*").eq("post_id", post.id).order("created_at"));
      if (!error && data) list = data;
    } catch (e) { /* built copy */ }
  }
  const box = $("#replies"); if (!box || blog.current !== post) return;
  const replyHtml = r => `<div class="reply${r.status !== "published" ? " pending" : ""}" id="r-${esc(r.id)}">
      <div class="reply-head"><b>${esc(r.author_name || "Member")}</b><span class="muted">${esc(timeAgo(r.created_at))}</span>
        ${r.status === "pending" ? `<span class="badge q">Waiting for approval</span>` : r.status === "rejected" ? `<span class="badge out">Not approved</span>` : ""}
        ${account.isAdmin || (signedIn() && r.author_id === account.user.id) ? `<button type="button" class="link-btn" data-action="replyDelete" data-id="${esc(r.id)}">Delete</button>` : ""}</div>
      <div class="post-body reply-body">${mdToHtml(r.body_md, r.author_name !== "The Sports Mattress")}</div></div>`;
  const shown = list.filter(r => r.status === "published" || (signedIn() && r.author_id === account.user.id) || account.isAdmin);
  box.innerHTML = `<h2>Replies${shown.length ? ` <span class="muted">(${list.filter(r => r.status === "published").length})</span>` : ""}</h2>
    ${shown.length ? shown.map(replyHtml).join("") : `<p class="muted">No replies yet.${post.kind === "advice" ? " Help them out." : ""}</p>`}
    ${signedIn() ? `<form id="replyForm" class="reply-form" novalidate>
        <label for="replyBody">Add a reply</label>
        <textarea id="replyBody" rows="4" maxlength="10000" placeholder="${post.kind === "advice" ? "Your advice. Who would you start, and why?" : "Share your take."}"></textarea>
        <p class="auth-msg" id="replyMsg" role="alert"></p>
        <div class="row-actions"><button type="submit" class="btn primary">Post reply</button><small class="muted">${account.isAdmin ? "Your replies post right away." : "Replies show up once a moderator approves them."}</small></div></form>`
      : `<p class="panel panel-pad"><a href="#login">Log in</a> or <a href="#signup">create a free account</a> to reply.</p>`}`;
  cleanLinks(box);
}
async function onReplySubmit(e) {
  if (e.target.id !== "replyForm") return;
  const post = blog.current, body = $("#replyBody").value.trim(), msg = $("#replyMsg");
  if (!post || !body) { msg.textContent = "Write something first."; msg.className = "auth-msg bad"; return; }
  const btn = e.target.querySelector("button[type=submit]"); btn.disabled = true;
  const row = { post_id: post.id, body_md: body };
  if (account.isAdmin) row.status = "published";
  const { error } = await sb.from("post_replies").insert(row);
  btn.disabled = false;
  if (error) { msg.textContent = friendlyError(error); msg.className = "auth-msg bad"; return; }
  toast(account.isAdmin ? "Reply posted" : "Thanks! Your reply will show once a moderator approves it.");
  loadReplies(post);
}

// ---------------------------------------------------------------- weekly email
function newsletterBox(source) {
  return `<section class="panel nl" aria-labelledby="nl-${source}">
    <div class="nl-copy"><p class="eyebrow">Free weekly email</p>
      <h2 id="nl-${source}">Get the Sunday cheat sheet</h2>
      <p>Every Saturday during the season: the best matchups at every position, usage risers, injury news and our close start/sit calls. Two-minute read.</p></div>
    <form class="nl-form" data-newsletter="${source}" novalidate>
      <label class="sr-only" for="nl-email-${source}">Email address</label>
      <input id="nl-email-${source}" name="email" type="email" autocomplete="email" inputmode="email" placeholder="you@email.com" required maxlength="254">
      <input name="website" type="text" tabindex="-1" autocomplete="off" class="nl-hp" aria-hidden="true">
      <button type="submit" class="btn primary">Sign me up</button>
      <p class="nl-note">Free. Unsubscribe any time. <a href="${CLEAN ? "/privacy/" : "#privacy"}">Privacy</a></p>
      <p class="nl-msg" role="status" aria-live="polite"></p>
    </form>
  </section>`;
}
async function onNewsletterSubmit(e) {
  const form = e.target.closest && e.target.closest("form[data-newsletter]");
  if (!form) return;
  e.preventDefault();
  const msg = form.querySelector(".nl-msg"), btn = form.querySelector("button"), email = form.email.value.trim();
  if (form.website.value) return;                                          // bots fill the hidden field
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { msg.textContent = "Enter a valid email address."; form.email.focus(); return; }
  if (!sb) { msg.textContent = "Sign-up isn't available right now. Please try again later."; return; }
  btn.disabled = true; msg.textContent = "Signing you up…";
  const { error } = await sb.rpc("subscribe", { p_email: email, p_source: form.dataset.newsletter });
  btn.disabled = false;
  if (error) { msg.textContent = "That didn't work. Check the address and try again."; return; }
  form.innerHTML = `<p class="nl-done"><strong>You're in.</strong> Watch your inbox for a welcome email, then the cheat sheet every Saturday.</p>`;
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({ event: "newsletter_signup", signup_source: form.dataset.newsletter });
}
document.addEventListener("submit", onNewsletterSubmit, true);

async function renderUnsubscribe() {
  const token = new URLSearchParams(location.search).get("t") || "";
  const head = pageHead("Weekly email", "Unsubscribe", "");
  if (!/^[0-9a-f-]{36}$/i.test(token)) {
    $("#page").innerHTML = `${head}<div class="panel panel-pad"><p>This unsubscribe link is incomplete. Use the link at the bottom of any of our emails, or email <a href="mailto:${CONTACT}">${CONTACT}</a> and we'll remove you.</p></div>`;
    return;
  }
  $("#page").innerHTML = `${head}<div class="panel panel-pad"><p class="loading">Unsubscribing…</p></div>`;
  const { data, error } = sb ? await sb.rpc("unsubscribe", { p_token: token }) : { error: true };
  $("#page").innerHTML = `${head}<div class="panel panel-pad">${error || !data
    ? `<p>We couldn't find that subscription. If you're still getting emails, reply to one or email <a href="mailto:${CONTACT}">${CONTACT}</a> and we'll remove you.</p>`
    : `<p><strong>You're unsubscribed.</strong> You won't get any more emails from us. Changed your mind? You can sign up again any time on the <a href="#home">home page</a>.</p>`}</div>`;
  cleanLinks($("#page"));
}
function renderNotFound() {
  $("#page").innerHTML = `${pageHead("404", "Page not found", "That page doesn't exist or has moved.")}
    <p><a class="btn primary" href="#home">Go to this week's matchups</a></p>
    <p class="muted">Or try the <a href="#trade">Trade Analyzer</a>, <a href="#start-sit">Start / Sit</a> or the <a href="#forum">forum</a>.</p>`;
  cleanLinks($("#page"));
}

// ---------------------------------------------------------------- write (any member; admins publish directly)
async function renderWrite() {
  if (!sb) { $("#page").innerHTML = noAuth(); return; }
  if (!account.ready) { $("#page").innerHTML = `<p class="loading">Loading…</p>`; return; }
  if (!signedIn()) { navigate("login"); return; }
  if (!account.loaded) { $("#page").innerHTML = `<p class="loading">Loading…</p>`; return; }
  const admin = account.isAdmin;
  if (!blog.list) {
    let q = sb.from("posts").select("*").order("updated_at", { ascending: false });
    if (!admin) q = q.eq("author_id", account.user.id);
    const { data, error } = await q;
    blog.list = error ? [] : data;
  }
  const e = blog.editing;
  const listHtml = blog.list.map(p => { const st = STATUS_LABEL[p.status] || STATUS_LABEL.draft; return `<div class="list-row">
      <div>${kindTag(p.kind)} <b>${esc(p.title)}</b> <span class="badge ${st[1]}">${st[0]}</span>
        <small class="muted" style="display:block">${admin ? `${esc(p.author_name || "")} · ` : ""}updated ${esc(timeAgo(p.updated_at))}${p.status === "rejected" && p.review_note ? ` · Moderator: ${esc(p.review_note)}` : ""}</small></div>
      <div class="row-actions"><button type="button" class="btn small" data-action="editPost" data-id="${p.id}">Edit</button>
        ${p.status === "published" ? `<a class="btn small" href="${postPath(p.slug)}">View</a>` : ""}</div></div>`; }).join("");
  if (!e) {
    $("#page").innerHTML = `
      <div class="pro-head">${pageHead("Forum", admin ? "All threads" : "Your threads", admin ? "Every thread on the site. New member threads also show in Review." : "Start a thread, save drafts and see what's been approved.")}
        <div class="row-actions">${admin ? `<a class="btn" href="#moderate">Review${blog.pending ? ` (${blog.pending})` : ""}</a>` : ""}<button type="button" class="btn primary" data-action="newPost">Start a thread</button></div></div>
      <div class="panel list">${listHtml || `<p class="empty">No threads yet. Tap <b>Start a thread</b> to write your first.</p>`}</div>
      ${admin ? "" : `<p class="muted" style="font-size:13px">Threads are reviewed before they go live, usually within a day. Keep it about fantasy football, be respectful, and don't post other people's paid content.</p>`}`;
    cleanLinks($("#page"));
    return;
  }
  const kind = e.kind || "article";
  const head = admin ? (e.status === "published" ? `Live at /forum/${esc(e.slug)}/` : "Draft: only you can see it until you publish.")
    : e.status === "published" ? "This thread is live. Saving changes sends it back for approval." : e.status === "rejected" ? `Not approved${e.review_note ? `: ${esc(e.review_note)}` : ""}. Edit and resubmit.` : "Submit it and a moderator will review it, usually within a day.";
  $("#page").innerHTML = `
    <div class="pro-head">${pageHead("Forum", e.id ? "Edit thread" : "Start a thread", head)}
      <button type="button" class="btn" data-action="closeEditor">← ${admin ? "All threads" : "Your threads"}</button></div>
    <form class="editor" id="postForm" novalidate>
      <div class="editor-main panel panel-pad">
        <div class="field"><label>Type</label><div class="seg seg-wrap" role="group" aria-label="Thread type">${Object.entries(KINDS).map(([k, l]) =>
          `<button type="button" data-action="peKind" data-k="${k}" aria-pressed="${kind === k}">${l}</button>`).join("")}</div><small class="muted">${esc(KIND_HINT[kind])}</small></div>
        <div class="field"><label for="peTitle">${kind === "advice" ? "Your question" : "Title"}</label><input id="peTitle" type="text" maxlength="140" value="${esc(e.title || "")}" placeholder="${kind === "advice" ? "Start Puka or Chase this week? (12-team PPR)" : "A headline people will click"}"></div>
        ${admin ? `<div class="field"><label for="peSlug">Address</label><div class="slug-row"><span class="muted">sportsmattress.io/forum/</span><input id="peSlug" type="text" maxlength="80" value="${esc(e.slug || "")}" placeholder="auto-from-title" ${e.id && e.status === "published" ? "readonly" : ""}></div></div>` : ""}
        <div class="field"><label for="peExcerpt">Summary <small class="muted">(optional, 1–2 sentences shown in the list and on Google)</small></label><textarea id="peExcerpt" rows="2" maxlength="300">${esc(e.excerpt || "")}</textarea></div>
        <div class="field"><label>${kind === "advice" ? "Details" : kind === "stats" ? "Stats and notes" : "Article"}</label>
          <div class="md-toolbar" role="toolbar" aria-label="Formatting">
            <button type="button" data-md="bold" title="Bold"><b>B</b></button><button type="button" data-md="italic" title="Italic"><i>I</i></button>
            <button type="button" data-md="h2" title="Heading">H2</button><button type="button" data-md="h3" title="Subheading">H3</button>
            <button type="button" data-md="link" title="Link">Link</button><button type="button" data-md="ul" title="Bullet list">• List</button>
            <button type="button" data-md="ol" title="Numbered list">1. List</button><button type="button" data-md="quote" title="Quote">“ Quote</button>
            <button type="button" data-md="table" title="Stats table">Table</button>
            <label class="md-upload" title="Insert image">Image<input type="file" accept="image/*" id="peImage" hidden></label>
            <span class="md-tabs"><button type="button" data-action="mdTab" data-v="write" aria-pressed="${!blog.preview}">Write</button><button type="button" data-action="mdTab" data-v="preview" aria-pressed="${blog.preview}">Preview</button></span>
          </div>
          <textarea id="peBody" rows="18" ${blog.preview ? "hidden" : ""} placeholder="${kind === "advice" ? "League size, scoring, your roster and the options you're choosing between." : "**bold**, *italic*, ## Heading, - bullet, [link](https://...)"}">${esc(e.body_md || "")}</textarea>
          <div class="post-body md-preview panel-pad" id="pePreview" ${blog.preview ? "" : "hidden"}>${blog.preview ? mdToHtml(e.body_md) : ""}</div>
        </div>
      </div>
      <aside class="editor-side">
        <div class="panel panel-pad editor-box">
          <div class="field"><label for="peCover">Cover image <small class="muted">(optional)</small></label>
            ${e.cover_url ? `<img class="cover-prev" src="${esc(e.cover_url)}" alt="">` : ""}
            <input id="peCover" type="file" accept="image/*"><small class="muted">JPG, PNG or WebP up to 5 MB.</small>
            ${e.cover_url ? `<button type="button" class="link-btn" data-action="removeCover" style="font-size:13px">Remove cover</button>` : ""}</div>
          <div class="field"><label for="peTags">Tags <small class="muted">(comma separated)</small></label><input id="peTags" type="text" value="${esc((e.tags || []).join(", "))}" placeholder="Week 13, Waivers, Dynasty"></div>
          ${admin ? `<div class="field"><label for="peAuthor">Author</label><input id="peAuthor" type="text" maxlength="60" value="${esc(e.author_name || "The Sports Mattress")}"></div>`
            : `<p class="muted" style="margin:0;font-size:13px">Posting as <b>${esc(displayName())}</b>. Change your display name in <a href="#account">Your Account</a>.</p>`}
        </div>
        <div class="panel panel-pad editor-box">
          <p class="auth-msg" id="authMsg" role="alert"></p>
          ${admin ? `<button type="button" class="btn primary wide" data-action="savePost" data-to="published">${e.status === "published" ? "Update published thread" : "Publish"}</button>
            <button type="button" class="btn wide" data-action="savePost" data-to="draft">${e.status === "published" ? "Unpublish (back to draft)" : "Save draft"}</button>`
            : `<button type="button" class="btn primary wide" data-action="savePost" data-to="pending">${e.status === "pending" ? "Update submission" : "Submit for approval"}</button>
            <button type="button" class="btn wide" data-action="savePost" data-to="draft">Save draft</button>`}
          ${e.id ? `<button type="button" class="btn wide danger-ghost" data-action="deletePost" data-id="${e.id}">Delete thread</button>` : ""}
        </div>
      </aside>
    </form>`;
  cleanLinks($("#page"));
}
function editorValues() {
  const e = blog.editing;
  e.title = $("#peTitle").value.trim();
  if ($("#peSlug")) e.slug = slugify($("#peSlug").value || e.title);
  e.excerpt = $("#peExcerpt").value.trim();
  if ($("#peBody")) e.body_md = $("#peBody").value;
  e.tags = $("#peTags").value.split(",").map(t => t.trim()).filter(Boolean).slice(0, 8);
  if ($("#peAuthor")) e.author_name = $("#peAuthor").value.trim();
  return e;
}
async function uploadImage(file, folder) {
  if (!file) return null;
  if (file.size > 5 * 1024 * 1024) { toast("Images must be 5 MB or smaller", "bad"); return null; }
  const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
  const base = account.isAdmin ? folder : `members/${account.user.id}`;
  const path = `${base}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await sb.storage.from("blog").upload(path, file, { contentType: file.type, upsert: false });
  if (error) { toast("Upload failed: " + friendlyError(error), "bad"); return null; }
  return sb.storage.from("blog").getPublicUrl(path).data.publicUrl;
}
function mdInsert(kind) {
  const ta = $("#peBody"); if (!ta) return;
  const [a, b] = [ta.selectionStart, ta.selectionEnd], sel = ta.value.slice(a, b);
  if (kind === "table") {
    const t = "\n| Player | Targets | Yards | TD |\n|---|---|---|---|\n| Name | 0 | 0 | 0 |\n";
    ta.setRangeText(t, a, b, "end"); ta.focus(); return;
  }
  const wrap = { bold: ["**", "**", "bold text"], italic: ["*", "*", "italic text"], link: ["[", "](https://)", "link text"] }[kind];
  const line = { h2: "## ", h3: "### ", ul: "- ", ol: "1. ", quote: "> " }[kind];
  let ins, caret;
  if (wrap) { ins = wrap[0] + (sel || wrap[2]) + wrap[1]; caret = a + ins.length; }
  else { const start = ta.value.lastIndexOf("\n", a - 1) + 1; ta.setSelectionRange(start, start); ins = line; caret = b + line.length; ta.setRangeText(ins, start, start, "end"); ta.focus(); ta.setSelectionRange(caret, caret); return; }
  ta.setRangeText(ins, a, b, "end"); ta.focus(); ta.setSelectionRange(caret, caret);
}

// ---------------------------------------------------------------- moderation (admins)
async function pendingCount() {
  if (!sb || !account.isAdmin) return 0;
  const [p, r] = await Promise.all([
    sb.from("posts").select("id", { count: "exact", head: true }).eq("status", "pending"),
    sb.from("post_replies").select("id", { count: "exact", head: true }).eq("status", "pending"),
  ]);
  blog.pending = (p.count || 0) + (r.count || 0);
  renderAcct();
  return blog.pending;
}
async function renderModerate() {
  if (!sb) { $("#page").innerHTML = noAuth(); return; }
  if (!account.ready || (signedIn() && !account.loaded)) { $("#page").innerHTML = `<p class="loading">Loading…</p>`; return; }
  if (!signedIn()) { navigate("login"); return; }
  if (!account.isAdmin) { renderNotFound(); return; }
  if (!blog.queue) {
    const [p, r] = await Promise.all([
      sb.from("posts").select("*").eq("status", "pending").order("submitted_at", { ascending: true }),
      sb.from("post_replies").select("*, posts(title, slug)").eq("status", "pending").order("created_at", { ascending: true }),
    ]);
    blog.queue = { posts: p.data || [], replies: r.data || [] };
    blog.pending = blog.queue.posts.length + blog.queue.replies.length; renderAcct();
  }
  const Q = blog.queue;
  const postHtml = p => `<div class="panel mod-item" id="m-${p.id}">
      <div class="mod-head">${kindTag(p.kind)}<b>${esc(p.title)}</b><span class="muted">by ${esc(p.author_name || "Member")} · ${esc(timeAgo(p.submitted_at || p.updated_at))}</span></div>
      ${p.excerpt ? `<p class="muted" style="margin:0">${esc(p.excerpt)}</p>` : ""}
      <details><summary>Read it</summary>${p.cover_url ? `<img class="cover-prev" src="${esc(p.cover_url)}" alt="">` : ""}<div class="post-body mod-body">${mdToHtml(p.body_md, true)}</div></details>
      <div class="mod-actions"><button type="button" class="btn small primary" data-action="modPost" data-id="${p.id}" data-to="published">Approve</button>
        <input type="text" maxlength="500" placeholder="Reason (shown to the author)" id="note-${p.id}">
        <button type="button" class="btn small" data-action="modPost" data-id="${p.id}" data-to="rejected">Reject</button></div></div>`;
  const replyHtml = r => `<div class="panel mod-item" id="m-${r.id}">
      <div class="mod-head"><b>${esc(r.author_name || "Member")}</b><span class="muted">replied to <a href="${postPath(r.posts ? r.posts.slug : "")}">${esc(r.posts ? r.posts.title : "a thread")}</a> · ${esc(timeAgo(r.created_at))}</span></div>
      <div class="post-body mod-body">${mdToHtml(r.body_md, true)}</div>
      <div class="mod-actions"><button type="button" class="btn small primary" data-action="modReply" data-id="${r.id}" data-to="published">Approve</button>
        <button type="button" class="btn small" data-action="modReply" data-id="${r.id}" data-to="rejected">Reject</button></div></div>`;
  $("#page").innerHTML = `
    <div class="pro-head">${pageHead("Forum", "Review submissions", "New threads, edits and replies from members. Nothing shows on the site until you approve it.")}
      <div class="row-actions"><a class="btn" href="#write">All threads</a><button type="button" class="btn" data-action="modRefresh">Refresh</button></div></div>
    <section class="section"><div class="section-head"><h2>Threads</h2><span class="muted">${Q.posts.length} waiting</span></div>
      ${Q.posts.length ? Q.posts.map(postHtml).join("") : `<p class="panel panel-pad empty">Nothing waiting.</p>`}</section>
    <section class="section"><div class="section-head"><h2>Replies</h2><span class="muted">${Q.replies.length} waiting</span></div>
      ${Q.replies.length ? Q.replies.map(replyHtml).join("") : `<p class="panel panel-pad empty">Nothing waiting.</p>`}</section>`;
  cleanLinks($("#page"));
}

Object.assign(ACTIONS, {
  copyLink: el => {
    const u = el.dataset.url;
    (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(() => toast("Link copied"), () => toast(u));
  },
  forumKind: el => { blog.kind = el.dataset.k; render(); },
  newPost: (el, ev) => {
    if (ev) ev.preventDefault();
    if (!signedIn()) { toast("Log in or create a free account to post"); navigate(account.ready ? "signup" : "login"); return; }
    blog.editing = { status: "draft", tags: [], kind: blog.kind !== "all" ? blog.kind : "article" }; blog.preview = false; navigate("write"); render();
  },
  editPost: async el => {
    const { data, error } = await sb.from("posts").select("*").eq("id", el.dataset.id).single();
    if (error) return toast(friendlyError(error), "bad");
    blog.editing = data; blog.preview = false; navigate("write"); render(); window.scrollTo(0, 0);
  },
  closeEditor: () => { blog.editing = null; render(); },
  peKind: el => { editorValues(); blog.editing.kind = el.dataset.k; render(); },
  mdTab: el => { editorValues(); blog.preview = el.dataset.v === "preview"; render(); },
  removeCover: () => { editorValues(); blog.editing.cover_url = null; render(); },
  savePost: async el => {
    const e = editorValues(), msg = $("#authMsg"), say = t => { msg.textContent = t; msg.className = "auth-msg bad"; };
    const to = el.dataset.to, admin = account.isAdmin;
    if (!e.title) return say(e.kind === "advice" ? "Add your question." : "Add a title.");
    if (to !== "draft" && !(e.body_md || "").trim() && e.kind !== "advice") return say("Write something before submitting.");
    let slug = e.slug || slugify(e.title);
    if (!slug) return say("Use some letters or numbers in the title.");
    // Members' addresses get a short suffix so two threads with the same title don't collide.
    if (!e.id && !admin) slug = `${slug.slice(0, 72)}-${Math.random().toString(36).slice(2, 7)}`;
    const row = { title: e.title, excerpt: e.excerpt || null, body_md: e.body_md || "", tags: e.tags, kind: e.kind || "article",
      cover_url: e.cover_url || null, status: to };
    if (!e.id || admin) row.slug = slug;
    if (admin) row.author_name = e.author_name || "The Sports Mattress";
    el.disabled = true;
    const q = e.id ? sb.from("posts").update(row).eq("id", e.id).select().single() : sb.from("posts").insert(row).select().single();
    const { data, error } = await q;
    el.disabled = false;
    if (error) return say(/duplicate|unique/i.test(error.message) ? "Another thread already uses that address. Change the title or address and try again." : friendlyError(error));
    blog.editing = null; blog.list = null; blog.posts = null;
    toast(to === "published" ? "Published! It's live in the forum." : to === "pending" ? "Submitted! It will go live once a moderator approves it." : "Draft saved");
    if (to === "published" && data) { navigate(`forum/${data.slug}`); return; }
    render();
  },
  deletePost: async el => {
    if (el.dataset.sure !== "1") { el.dataset.sure = "1"; el.textContent = "Tap again to delete"; setTimeout(() => { if (el.isConnected) { el.dataset.sure = ""; el.textContent = "Delete thread"; } }, 3000); return; }
    const { error } = await sb.from("posts").delete().eq("id", el.dataset.id);
    if (error) return toast(friendlyError(error), "bad");
    blog.editing = null; blog.list = null; blog.posts = null; toast("Thread deleted"); render();
  },
  replyDelete: async el => {
    const { error } = await sb.from("post_replies").delete().eq("id", el.dataset.id);
    if (error) return toast(friendlyError(error), "bad");
    toast("Reply deleted"); if (blog.current) loadReplies(blog.current);
  },
  modPost: async el => {
    const to = el.dataset.to, id = el.dataset.id, note = ($(`#note-${id}`) || {}).value || null;
    const { error } = await sb.from("posts").update(to === "rejected" ? { status: to, review_note: note } : { status: to, review_note: null }).eq("id", id);
    if (error) return toast(friendlyError(error), "bad");
    blog.queue.posts = blog.queue.posts.filter(p => p.id !== id); blog.posts = null; blog.list = null;
    toast(to === "published" ? "Approved. It's live." : "Rejected. The author can see your reason."); renderModerate();
  },
  modReply: async el => {
    const to = el.dataset.to, id = el.dataset.id;
    const { error } = await sb.from("post_replies").update({ status: to }).eq("id", id);
    if (error) return toast(friendlyError(error), "bad");
    blog.queue.replies = blog.queue.replies.filter(r => r.id !== id);
    toast(to === "published" ? "Reply approved" : "Reply rejected"); renderModerate();
  },
  modRefresh: () => { blog.queue = null; renderModerate(); },
});

// ---------------------------------------------------------------- Sports Mattress Pro
// Pro is a Stripe subscription ($10/month or $90/year). The billing function starts checkout, Stripe's webhook
// records the subscription, and the database's is_pro() decides access (admins are always Pro).
const BILLING_FN = (SB_CFG.url || "") + "/functions/v1/billing";
const PRO_PLANS = {
  yearly: { price: 90, per: "year", note: "Just $7.50 a month. Save 25%." },
  monthly: { price: 10, per: "month", note: "Cancel anytime." },
};
const PRO_PERKS = [
  ["Sports betting picks", "Our reverse line movement model for the NFL and college football, which hits about 60% of the time."],
  ["Your Pro team dashboard", "Link your fantasy team and get every stat that matters in one place: matchups, snap share, target share, hot and cold form, next week's matchup and a start/sit call for every player."],
  ["Preseason draft kits", "Rankings, tiers, sleepers, busts and printable cheat sheets to win your draft before the season starts."],
  ["No advertisements", "A clean site, every page."],
];
const pro = { config: undefined, sub: null, checking: false };
function isPro() { return !!(signedIn() && account.pro); }
async function loadPro() {
  if (!sb || !account.user) { account.pro = false; return; }
  try {
    const [p, s] = await Promise.all([sb.rpc("is_pro"), sb.from("subscriptions").select("*").maybeSingle()]);
    account.pro = p.data === true;
    pro.sub = s.data || null;
  } catch (e) { account.pro = false; }
}
async function billingConfig() {
  if (pro.config !== undefined) return pro.config;
  pro.config = null;
  try { pro.config = await getJSON(BILLING_FN); } catch (e) { pro.config = { configured: false }; }
  return pro.config;
}
async function callBilling(body) {
  const { data } = await sb.auth.getSession();
  const token = data && data.session && data.session.access_token;
  const r = await within(fetch(BILLING_FN, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }), 20000);
  const out = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(out.error || "Couldn't reach the payment system. Try again in a minute.");
  return out;
}
function proPlans(where) {
  const plan = (k, best) => { const P = PRO_PLANS[k]; return `<div class="plan${best ? " best" : ""}">
      ${best ? `<span class="plan-flag">Best value</span>` : ""}
      <span class="plan-name">${k === "yearly" ? "Yearly" : "Monthly"}</span>
      <span class="plan-price">$${P.price}<small>/${P.per}</small></span>
      <span class="plan-note">${P.note}</span>
      <button type="button" class="btn ${best ? "primary" : ""} wide" data-action="proBuy" data-plan="${k}">Get Pro ${k === "yearly" ? "for a year" : "monthly"}</button></div>`; };
  return `<section class="panel pro-offer${where === "compact" ? " compact" : ""}">
    <div class="pro-offer-head"><span class="pro-badge">PRO</span><h2>Upgrade to Sports Mattress Pro</h2></div>
    <ul class="pro-perks">${PRO_PERKS.map(([t, d]) => `<li><b>${t}</b><span>${d}</span></li>`).join("")}</ul>
    <div class="plans">${plan("yearly", true)}${plan("monthly", false)}</div>
    <p class="muted pro-fine">Secure checkout with Stripe. ${signedIn() ? "" : "You'll create a free account first. "}Cancel anytime from Your Account.</p>
  </section>`;
}
async function proBuy(plan) {
  if (!signedIn()) { store.set("tsm-return", "pro"); store.set("tsm-pro-plan", plan); toast("Create a free account first, then finish upgrading"); navigate("signup"); return; }
  const c = await billingConfig();
  if (!c || !c.configured) { toast("Pro checkout opens very soon. Check back shortly!"); return; }
  try { const { url } = await callBilling({ action: "checkout", plan }); location.href = url; }
  catch (e) { toast(e.message, "bad"); }
}
async function proPortal() {
  try { const { url } = await callBilling({ action: "portal" }); location.href = url; }
  catch (e) { toast(e.message, "bad"); }
}
// Back from Stripe Checkout: the webhook can take a few seconds, so check a few times.
async function proCheckoutReturn() {
  const q = new URLSearchParams(location.search), result = q.get("checkout");
  if (!result) return;
  history.replaceState(null, "", location.pathname);
  if (result === "cancel") { toast("Checkout cancelled. You weren't charged."); return; }
  pro.checking = true; render();
  for (let i = 0; i < 10 && !isPro(); i++) { await new Promise(r => setTimeout(r, 2000)); if (account.user) await loadPro(); }
  pro.checking = false;
  toast(isPro() ? "Welcome to Sports Mattress Pro!" : "Payment received. Pro will switch on in a minute. Refresh if it doesn't.");
  renderAcct(); render();
}
function proStatusLine() {
  const s = pro.sub;
  if (account.isAdmin && !s) return "Pro (admin)";
  if (!s) return "";
  const end = s.current_period_end ? new Date(s.current_period_end).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }) : "";
  return `${s.plan === "yearly" ? "Yearly" : "Monthly"} plan · ${s.cancel_at_period_end ? `ends ${end}` : s.status === "past_due" ? "payment past due" : `renews ${end}`}`;
}

// ---- Pro team dashboard
let weekRankCache = null;
function weekRanks(f) {
  // Each player's matchup-adjusted rank at his position this week (same as the start/sit cheat sheet).
  if (weekRankCache && weekRankCache.f === f && weekRankCache.d === D) return weekRankCache.m;
  const m = new Map();
  POS.forEach(pos => D.players.filter(p => p.pos === pos).map(p => ({ p, x: project(p, f).proj })).filter(r => r.x > 0)
    .sort((a, b) => b.x - a.x).forEach((r, i) => m.set(r.p.id, i + 1)));
  weekRankCache = { f, d: D, m };
  return m;
}
function proCall(p, f) {
  if (offseason()) return { call: "Season over", cls: "mid", rank: null };
  const u = unavailable(p);
  if (u) return { call: "Sit", cls: "bad", why: `He's ${u}.`, rank: null };
  const rank = weekRanks(f).get(p.id), [st, fl] = START_LINES[p.pos];
  if (rank && rank <= st) return { call: "Start", cls: "good", rank };
  if (rank && rank <= fl) return { call: p.pos === "QB" || p.pos === "TE" ? "Streamer" : "Flex", cls: "mid", rank };
  return { call: "Sit", cls: "bad", rank };
}
const matchWord = r => (r >= 25 ? "great" : r >= 17 ? "good" : r >= 9 ? "tough" : "very tough");
function nextGame(p) {
  const t = D.teams[p.team]; if (!t || !t.sched) return null;
  const g = t.sched.find(([w]) => w > D.week);
  return g ? { w: g[0], opp: g[1], away: g[2], rank: D.defenses[p.pos][g[1]].rank[state.fmt] } : null;
}
function arrow(a, b) { if (a == null || b == null) return ""; const d = b - a; return Math.abs(d) < 0.02 ? "" : d > 0 ? `<i class="up" title="Up over the last 3">▲</i>` : `<i class="down" title="Down over the last 3">▼</i>`; }
function proCard(p, slot) {
  const f = state.fmt, pr = project(p, f), d = defFor(p), m = playerModel(f).byId.get(p.id), form = m ? formOf(m) : { label: "—", cls: "mid" };
  const c = proCall(p, f), t = teamOf(p), nx = nextGame(p), s = p.season || {}, r = p.recent || {};
  const stat = (label, a, b, fmt = pct) => `<div class="ps"><span>${label}</span><b>${a == null ? "—" : fmt(a)} ${arrow(a, b)}</b><small>Last 3: ${b == null ? "—" : fmt(b)}</small></div>`;
  const usage = [stat("Snap share", s.snap, r.snap)];
  if (p.pos !== "QB") usage.push(stat("Target share", s.tgtShare, r.tgtShare));
  if (p.pos === "WR" || p.pos === "TE") usage.push(stat("Air yards share", s.airShare, r.airShare));
  if (p.pos === "RB" || p.pos === "QB") usage.push(stat("Rush share", s.rushShare, r.rushShare));
  usage.push(stat("Red-zone chances", (s.rzTgt || 0) + (s.rzCar || 0), (r.rzTgt || 0) + (r.rzCar || 0), v => f1(v)));
  const why = c.why || (d ? `${c.call === "Start" ? "Start him." : c.call === "Sit" ? "Sit him if you have a comparable option." : "A borderline play."} ${p.pos}${c.rank || "—"} this week by our projection, with a ${matchWord(d.rank[f])} matchup${t.implied != null ? ` and his team projected for ${f1(t.implied)} points` : ""}.` : "");
  return `<article class="panel pcard">
    <header class="pcard-head">${avatar(p)}<div class="meta"><span>${slot ? `<span class="slot-tag sm">${esc(SLOT_TAG[slot] || slot)}</span> ` : ""}${plink(p)} ${injBadge(p)}</span>
      <small>${p.pos} · ${teamLogo(p.team, "sm")}${esc(p.team)} · ${esc(oppText(p))}</small></div>
      <div class="pcard-call"><span class="tag ${c.cls}">${esc(c.call)}</span><b>${unavailable(p) ? "—" : f1(pr.proj)}</b><small>proj pts</small></div></header>
    ${why ? `<p class="pcard-why">${esc(why)}</p>` : ""}
    ${matchupSummary(p) || `<div class="msum"><span class="k">Matchup summary</span><span class="muted">${esc(oppText(p))}</span></div>`}
    <div class="pcard-grid three">
      <div class="pm"><span class="k">Next week</span>${nx ? `<span>${nx.away ? "@" : "vs"} ${teamLogo(nx.opp, "sm")}<b>${esc(nx.opp)}</b> ${rankChip(nx.rank, `Rank vs ${p.pos}`)}</span><small>Week ${nx.w} · ${esc(matchWord(nx.rank))} matchup</small>` : `<span class="muted">—</span>`}</div>
      <div class="pm"><span class="k">Form</span><span><span class="tag ${form.cls}">${esc(form.label)}</span></span><small>${f1(pts(p.l3, f))} last 3 · ${f1(pts(p.ppg, f))} season</small></div>
      <div class="pm"><span class="k">Team total</span><span><b>${t.implied != null ? f1(t.implied) : "—"}</b></span><small>${t.total != null ? `O/U ${t.total}` : "No line yet"}</small></div>
    </div>
    <div class="pcard-usage">${usage.join("")}</div>
  </article>`;
}
let chartStops = null;
function matchupRow(p) {
  const block = D.positions && D.positions[p.pos];
  return block ? block.rows.find(r => r.team === p.team && !r.bye) : null;
}
function matchupSummary(p) {
  const f = state.fmt, r = matchupRow(p), d = defFor(p);
  if (!r || !d) return "";
  const block = D.positions[p.pos], key = p.pos + f;
  if (!chartStops || chartStops.d !== D) chartStops = { d: D };
  if (!chartStops[key]) {
    const playing = block.rows.filter(x => !x.bye);
    const st = { fppg: stops(playing.map(x => x.def.fppg[f])), pa: stops(playing.filter(x => x.def.pa).map(x => x.def.pa.pts[f])) };
    block.columns.forEach(c => { st[c.key] = stops(playing.map(x => x.def.stats[c.key])); });
    chartStops[key] = st;
  }
  const st = chartStops[key], def = r.def;
  const cell = (label, v, stopsFor, dp, sub, mid) => `<div class="mstat" style="background:${scaleColor(v, ...stopsFor, mid)}"><span>${label}</span><b>${Number(v).toFixed(dp)}</b>${sub ? `<small>${sub}</small>` : ""}</div>`;
  return `<div class="msum">
    <div class="msum-head"><span class="k">Matchup summary</span>
      <span class="msum-opp">${p.away ? "@" : "vs"} ${teamLogo(p.opp, "sm")}<b>${esc(D.teams[p.opp] ? D.teams[p.opp].name : p.opp)}</b> defense</span>
      <span class="msum-rank">${rankChip(d.rank[f], `Rank vs ${p.pos}`)} <span>Rank ${d.rank[f]} of 32 vs ${p.pos}s · ${esc(matchWord(d.rank[f]))} matchup</span></span></div>
    <div class="msum-stats">
      ${cell("FPPG allowed", def.fppg[f], st.fppg, 1)}
      ${block.columns.map(c => cell(c.label, def.stats[c.key], st[c.key], c.dp, "", YELLOW)).join("")}
      ${def.pa ? cell(`PA Wk ${D.prevWeek}`, def.pa.pts[f], st.pa, 1, esc(def.pa.who)) : ""}
    </div></div>`;
}
function lockedCard(p) {
  return `<article class="panel pcard locked-card" aria-label="Locked: upgrade to Pro">
    <header class="pcard-head">${avatar(p)}<div class="meta"><span><b>${esc(p.name)}</b></span><small>${p.pos} · ${esc(p.team)}</small></div>
      <div class="pcard-call"><span class="tag mid">???</span><b>••</b><small>proj pts</small></div></header>
    <div class="pcard-blur" aria-hidden="true" inert><div class="pcard-grid"><div class="pm"><span class="k">This week</span><span>vs ●●● 12</span></div><div class="pm"><span class="k">Next week</span><span>@ ●●● 27</span></div>
      <div class="pm"><span class="k">Form</span><span>Hot</span></div><div class="pm"><span class="k">Team total</span><span>24.5</span></div></div></div>
    <div class="lock-over"><span aria-hidden="true">🔒</span><b>Pro only</b><button type="button" class="btn small primary" data-action="proScroll">Unlock</button></div>
  </article>`;
}
// ---- Pro hub: betting, team, start/sit and trade in one page. Non-Pro visitors get a working glimpse of each.
const hub = { a: null, b: null, give: null, get: null };
// Blurred previews: same look, but links and buttons become plain text so keyboards and screen readers skip them.
function blurHtml(html) {
  return html.replace(/<a\b[^>]*>/g, "<span>").replace(/<\/a>/g, "</span>").replace(/<button\b[^>]*>/g, "<span>").replace(/<\/button>/g, "</span>")
    .replace(/<(input|select)\b[^>]*>/g, "").replace(/<\/select>/g, "");
}
function lockStrip(text) {
  return `<div class="hub-lock"><span aria-hidden="true">🔒</span><span>${text}</span><button type="button" class="btn small primary" data-action="proScroll">Unlock with Pro</button></div>`;
}
function hubNav() {
  return `<nav class="hub-nav" aria-label="Pro sections">${[["hub-betting", "Sports betting"], ["hub-team", "Your team"], ["hub-ss", "Start / Sit"], ["hub-trade", "Trade"]]
    .map(([id, l]) => `<button type="button" class="chip" data-action="proJump" data-to="${id}">${l}</button>`).join("")}</nav>`;
}
// Betting: Pro sees today's plays; everyone sees the record and last 10.
function hubBetting(isP) {
  if (isP && !bet.games) { loadBets().then(() => { if (state.page === "pro") render(); }); }
  if (!bet.results) { loadPublicResults().then(() => { if (state.page === "pro") render(); }); }
  const S = rlmSummary(bet.results || []), w = S.rec.NFL[0] + S.rec.NCAAF[0], l = S.rec.NFL[1] + S.rec.NCAAF[1];
  const etDay = d => new Date(d).toLocaleDateString("en-CA", { timeZone: "America/New_York" }), today = etDay(Date.now());
  const plays = isP && bet.games ? bet.games.map(g => ({ g, e: rlmEval(g) })).filter(r => r.e.signal && r.e.result == null && (!r.g.kickoff || etDay(r.g.kickoff) === today)) : [];
  const fake = [["NFL", "1:00 PM ET", "•••••• +3.5"], ["NCAAF", "3:30 PM ET", "Under ••.5"], ["NFL", "8:20 PM ET", "•••••• −2"]];
  return `<section class="section hub-sec" id="hub-betting">
    <div class="section-head"><h2>Sports betting</h2><a href="#sports-betting">Full page →</a></div>
    <div class="hub-bet">
      <div class="panel panel-pad hub-bet-rec"><span class="k">Last 10</span><span class="v">${S.l10w}-${S.l10l}</span>${last10Html(S.last10)}
        <small class="muted">All-time ${wlp(w, l, S.rec.NFL[2] + S.rec.NCAAF[2])} · ${pctTxt(w, l)}</small></div>
      <div class="panel hub-bet-plays"><div class="hub-bet-head"><b>Today's plays</b><span class="muted">${isP ? `${plays.length} play${plays.length === 1 ? "" : "s"}` : "Pro only"}</span></div>
        ${isP
          ? (plays.length ? `<ul class="hub-plays">${plays.map(({ g, e }) => `<li><span class="tag mid">${esc(g.league)}</span><b>${esc(e.pick)}</b><small>${esc(g.away)} @ ${esc(g.home)} · ${esc(kickTxt(g.kickoff))}</small></li>`).join("")}</ul>`
            : `<p class="muted hub-empty">No plays yet today. We run the model about an hour before kickoff.</p>`)
          : `<ul class="hub-plays blurred" aria-hidden="true" inert>${fake.map(([lg, t, pick]) => `<li><span class="tag mid">${lg}</span><b>${pick}</b><small>•••••• @ •••••• · ${t}</small></li>`).join("")}</ul>${lockStrip("Today's picks are for Pro members.")}`}
      </div>
    </div></section>`;
}
// Start/Sit: pre-loaded with the closest lineup decision on the team.
function ssDefaults(lineup, bench) {
  const flexy = x => x.p && ["RB", "WR", "TE"].includes(x.p.pos) && !unavailable(x.p);
  const starters = lineup.filter(flexy).sort((a, b) => a.proj - b.proj), subs = bench.filter(flexy).sort((a, b) => b.proj - a.proj);
  if (starters[0] && subs[0]) return [starters[0].p, subs[0].p];
  const all = [...lineup, ...bench].filter(x => x.p).map(x => x.p);
  return [all[0] || null, all[1] || null];
}
// ---- Pro Start / Sit: win chance, floor/ceiling, a deeper side-by-side, and every close call on the roster.
function normCdf(z) {
  // Abramowitz–Stegun approximation of the standard normal CDF.
  const t = 1 / (1 + 0.2316419 * Math.abs(z)), d = 0.3989423 * Math.exp(-z * z / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 0 ? 1 - p : p;
}
function spreadOf(p, f) {
  // How much his weekly scores swing (standard deviation), with a floor so small samples aren't overconfident.
  const m = playerModel(f).byId.get(p.id), w = m ? m.weekly : [];
  if (w.length < 2) return Math.max(4, pts(p.ppg, f) * 0.45);
  const mean = w.reduce((a, b) => a + b, 0) / w.length;
  return Math.max(3, Math.sqrt(w.reduce((s, x) => s + (x - mean) ** 2, 0) / (w.length - 1)));
}
function winChance(A, B, f) {
  if (unavailable(A) && !unavailable(B)) return 0;
  if (unavailable(B) && !unavailable(A)) return 1;
  const a = project(A, f).proj, b = project(B, f).proj;
  return normCdf((a - b) / Math.sqrt(spreadOf(A, f) ** 2 + spreadOf(B, f) ** 2));
}
function floorCeil(p, f) {
  // His 20th and 80th percentile weeks, nudged by this week's matchup.
  const m = playerModel(f).byId.get(p.id), w = m ? m.weekly : [], k = project(p, f).factor || 1;
  if (!w.length) return [null, null];
  return [percentile(w, 0.2) * k, percentile(w, 0.8) * k];
}
function closeCalls(lineup, bench, f) {
  // Bench players who could fill a starter's spot and project within 3 points of him.
  const out = [];
  lineup.forEach(x => {
    if (!x.p || unavailable(x.p)) return;
    bench.forEach(y => {
      if (!y.p || unavailable(y.p) || !ELIGIBLE[x.slot].includes(y.p.pos)) return;
      const d = x.proj - y.proj;
      if (d >= 0 && d < 3) out.push({ a: x.p, b: y.p, slot: x.slot, d, win: winChance(x.p, y.p, f) });
    });
  });
  const seen = new Set();
  return out.sort((a, b) => a.d - b.d).filter(c => { const k = c.a.id + c.b.id; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 5);
}
function hubStartSit(isP, lineup, bench) {
  if (!hub.a || !hub.b || !byId.has(hub.a.id) || !byId.has(hub.b.id)) { const [a, b] = ssDefaults(lineup, bench); hub.a = hub.a && byId.has(hub.a.id) ? hub.a : a; hub.b = hub.b && byId.has(hub.b.id) ? hub.b : b; }
  const A = hub.a, B = hub.b, f = state.fmt;
  const v = A && B && !offseason() ? verdictFor(A, B, f) : null;
  const team = [...lineup, ...bench].filter(x => x.p).map(x => x.p);
  const chips = team.map(p => `<button type="button" class="chip${(A && p.id === A.id) || (B && p.id === B.id) ? " on" : ""}" data-action="hubPick" data-id="${esc(p.id)}"${isP ? "" : " disabled"}>${esc(lastName(p.name))} <small>${p.pos}</small></button>`).join("");
  let compare = "", calls = "";
  if (v) {
    const wa = winChance(A, B, f), fa = floorCeil(A, f), fb = floorCeil(B, f);
    const ma = playerModel(f).byId.get(A.id), mb = playerModel(f).byId.get(B.id);
    const da = defFor(A), db = defFor(B), na = nextGame(A), nb = nextGame(B), ta = teamOf(A), tb = teamOf(B);
    const share = p => p.pos === "RB" ? ["Rush share (last 3)", p.recent.rushShare] : p.pos === "QB" ? ["Rush share (last 3)", p.recent.rushShare] : ["Target share (last 3)", p.recent.tgtShare];
    const row = (label, x, y, fmt, better = 1) => {
      const ok = x != null && y != null && !Number.isNaN(x) && !Number.isNaN(y) && x !== y;
      const ea = ok && (better > 0 ? x > y : x < y), eb = ok && !ea;
      return `<tr><th scope="row">${label}</th><td class="${ea ? "edge" : ""}">${x == null ? "—" : fmt(x)}</td><td class="${eb ? "edge" : ""}">${y == null ? "—" : fmt(y)}</td></tr>`;
    };
    const txt = (label, x, y) => `<tr><th scope="row">${label}</th><td>${x}</td><td>${y}</td></tr>`;
    const wx = p => { const w = teamOf(p).wx; return !w ? "—" : w.indoor ? "Indoors" : `${w.temp}° · ${w.wind} mph${(w.precip ?? 0) >= 40 ? ` · ${w.precip}% precip` : ""}`; };
    const [sl, sa] = share(A), [, sb] = share(B);
    compare = `<div class="hub-win"><span>${esc(A.name)}</span><div class="hub-win-bar" role="img" aria-label="${esc(A.name)} outscores ${esc(B.name)} ${Math.round(wa * 100)}% of the time"><i style="width:${Math.round(wa * 100)}%"></i></div><span>${esc(B.name)}</span>
        <small><b>${esc(wa >= 0.5 ? A.name : B.name)}</b> outscores ${esc(wa >= 0.5 ? B.name : A.name)} about <b>${Math.round(Math.max(wa, 1 - wa) * 100)}%</b> of the time</small></div>
      <div class="table-box"><table class="hub-cmp"><thead><tr><th></th><th scope="col">${plink(A)}</th><th scope="col">${plink(B)}</th></tr></thead><tbody>
        ${row("Projected points", unavailable(A) ? null : v.pa.proj, unavailable(B) ? null : v.pb.proj, f1)}
        ${row("Win chance", wa * 100, (1 - wa) * 100, x => `${Math.round(x)}%`)}
        ${row("Floor (bad week)", fa[0], fb[0], f1)}
        ${row("Ceiling (good week)", fa[1], fb[1], f1)}
        ${row("Boom rate", ma && ma.boom * 100, mb && mb.boom * 100, x => `${Math.round(x)}%`)}
        ${row("Bust rate", ma && ma.bust * 100, mb && mb.bust * 100, x => `${Math.round(x)}%`, -1)}
        ${txt("Matchup", da ? `${A.away ? "@" : "vs"} ${esc(A.opp)} ${rankChip(da.rank[f])}` : esc(oppText(A)), db ? `${B.away ? "@" : "vs"} ${esc(B.opp)} ${rankChip(db.rank[f])}` : esc(oppText(B)))}
        ${row("Team projected points", ta.implied, tb.implied, f1)}
        ${txt("Weather at kickoff", wx(A), wx(B))}
        ${row("Snap share (last 3)", A.recent.snap, B.recent.snap, pct)}
        ${row(sl, sa, sb, pct)}
        ${txt("Next week", na ? `${na.away ? "@" : "vs"} ${esc(na.opp)} ${rankChip(na.rank)}` : "—", nb ? `${nb.away ? "@" : "vs"} ${esc(nb.opp)} ${rankChip(nb.rank)}` : "—")}
      </tbody></table></div>`;
    const cc = closeCalls(lineup, bench, f);
    calls = `<div class="hub-calls"><h3>Every close call on your roster</h3>${cc.length ? `<ul>${cc.map(c => `<li><button type="button" class="hub-call" data-action="hubLoad" data-a="${esc(c.a.id)}" data-b="${esc(c.b.id)}">
        <span><b>${esc(lastName(c.a.name))}</b> vs <b>${esc(lastName(c.b.name))}</b> <small class="muted">${esc(SLOT_NAME[c.slot] || c.slot)} spot</small></span>
        <span class="muted">Lean ${esc(lastName(c.win >= 0.5 ? c.a.name : c.b.name))} · ${Math.round(Math.max(c.win, 1 - c.win) * 100)}%</span></button></li>`).join("")}</ul>`
      : `<p class="muted" style="margin:0">No close calls: your best lineup is clear this week.</p>`}</div>`;
  }
  return `<section class="section hub-sec" id="hub-ss">
    <div class="section-head"><h2>Start / Sit</h2><span class="pro-badge">PRO</span></div>
    <div class="panel panel-pad hub-ss">
      <p class="muted" style="margin:0">${A && B ? "Your closest lineup call this week, preloaded. Pick any two players to compare." : "Link your team to preload your closest lineup call."}</p>
      <div class="hub-ss-picks">
        <div class="field"><label for="proA">Player 1</label><input id="proA" type="search" list="playerList" autocomplete="off" value="${A ? esc(playerLabel(A)) : ""}"${isP ? "" : " disabled"}></div>
        <span class="hub-vs" aria-hidden="true">vs</span>
        <div class="field"><label for="proB">Player 2</label><input id="proB" type="search" list="playerList" autocomplete="off" value="${B ? esc(playerLabel(B)) : ""}"${isP ? "" : " disabled"}></div>
      </div>
      ${team.length ? `<div class="roster-chips"><span class="muted">${isP ? "Tap two from your team:" : "Your team:"}</span>${chips}</div>` : ""}
      ${v ? `<div class="verdict ${v.cls}"><p class="call">${esc(v.call)}</p><p class="margin">${esc(v.margin)}</p>
        ${isP ? (v.reasons.length ? `<ul>${v.reasons.map(r => `<li>${esc(r)}</li>`).join("")}</ul>` : "") : ""}</div>` : ""}
      ${v ? (isP ? compare + calls : `<div class="blurred" aria-hidden="true" inert>${blurHtml(compare)}</div>${lockStrip("See the win chance, floor and ceiling, weather, usage and every close call on your roster with Pro.")}`) : ""}
    </div></section>`;
}

// ---- Pro Trade: multi-player trades with lineup impact, roster timing tips, and buy-low targets at your weakest spot.
function lineupPts(players, slots, val) {
  const pool = players.map(p => ({ p, x: val(p) })).sort((a, b) => b.x - a.x), used = new Set();
  let sum = 0;
  slots.map((s, i) => ({ s, i })).sort((a, b) => ELIGIBLE[a.s].length - ELIGIBLE[b.s].length).forEach(({ s }) => {
    const best = pool.find(r => !used.has(r.p.id) && ELIGIBLE[s].includes(r.p.pos));
    if (best) { used.add(best.p.id); sum += best.x; }
  });
  return sum;
}
function weakestSpot(lineup, f) {
  // The fixed starting spot whose starter ranks worst at his position this week, relative to a starter's line.
  const ranks = weekRanks(f);
  let worst = null;
  lineup.forEach(x => {
    if (!x.p || !START_LINES[x.slot]) return;
    const r = unavailable(x.p) ? 99 : ranks.get(x.p.id) || 99, gap = r / START_LINES[x.slot][0];
    if (!worst || gap > worst.gap) worst = { pos: x.slot, p: x.p, rank: r, gap };
  });
  return worst && worst.gap > 0.8 ? worst : null;
}
function hubTrade(isP, team, lineup, slots) {
  const f = state.fmt, m = playerModel(f), ids = new Set(team.map(p => p.id));
  const rows = team.map(p => { const mm = m.byId.get(p.id); if (!mm) return null; const v = rosValue(p, f); return { p, v, t: timingOf(mm, v) }; }).filter(Boolean);
  const sells = rows.filter(r => r.t.k === "sell"), holds = rows.filter(r => r.t.k === "buy");
  const tip = r => `<li><b>${plink(r.p)}</b> <small class="muted">${r.p.pos} · ${esc(r.p.team)} · value ${f1(r.v.trade)}</small><span>${esc(r.t.why.slice(0, 2).join("; "))}.</span></li>`;
  hub.giveIds = (hub.giveIds || []).filter(id => ids.has(id));
  hub.getIds = (hub.getIds || []).filter(id => byId.has(id) && !ids.has(id));
  if (!hub.giveIds.length && !hub.touched && (sells[0] || rows[0])) hub.giveIds = [(sells[0] || rows[0]).p.id];
  const give = hub.giveIds.map(id => byId.get(id)), get = hub.getIds.map(id => byId.get(id));
  let check = "";
  if (give.length && get.length) {
    const a = sideValue(give), b = sideValue(get), diff = b.weighted - a.weighted, pctDiff = diff / (Math.max(a.weighted, b.weighted) || 1);
    const [call, cls] = pctDiff >= 0.15 ? ["You win this trade", "win"] : pctDiff >= 0.05 ? ["Slight edge to you", "win"] : pctDiff > -0.05 ? ["Fair trade", "even"] : pctDiff > -0.15 ? ["Slight edge to them", "lose"] : ["You lose this trade", "lose"];
    const after = [...team.filter(p => !hub.giveIds.includes(p.id)), ...get];
    const wk = p => (unavailable(p) ? 0 : project(p, f).proj), ros = p => rosValue(p, f).perGame;
    const nowWk = lineupPts(team, slots, wk), newWk = lineupPts(after, slots, wk);
    const nowRos = lineupPts(team, slots, ros), newRos = lineupPts(after, slots, ros);
    const po = list => list.reduce((s, p) => s + rosValue(p, f).playoff, 0);
    const delta = (x, y) => { const d = y - x; return `<b class="${d >= 0.05 ? "up" : d <= -0.05 ? "down" : ""}">${d >= 0 ? "+" : ""}${f1(d)}</b>`; };
    check = `<div class="hub-trade-verdict ${cls}"><b>${call}</b>
      <div class="hub-impact">
        <div><span class="k">Your lineup this week</span><span>${f1(nowWk)} → ${f1(newWk)} ${delta(nowWk, newWk)}</span></div>
        <div><span class="k">Lineup per week, rest of season</span><span>${f1(nowRos)} → ${f1(newRos)} ${delta(nowRos, newRos)}</span></div>
        <div><span class="k">Trade value</span><span>${f1(a.weighted)} → ${f1(b.weighted)} ${delta(a.weighted, b.weighted)}</span></div>
        <div><span class="k">Playoff points (Wk 15–17)</span><span>${f1(po(give))} → ${f1(po(get))} ${delta(po(give), po(get))}</span></div>
      </div>
      <small class="muted">Lineup numbers fill your starting spots before and after the trade, so depth and position fit count.</small>
      <button type="button" class="btn small" data-action="hubTradeFull">Open in Trade Analyzer</button></div>`;
  }
  // Buy-low targets at the weakest starting spot, each with one of your players of similar value to offer.
  const need = weakestSpot(lineup, f);
  let targets = "";
  if (need) {
    const mine = rows.filter(r => r.p.pos !== need.pos);
    const cands = D.players.filter(p => p.pos === need.pos && !ids.has(p.id) && !unavailable(p) && !(p.inj && /doubtful/i.test(p.inj.status)) && p.g >= 4)
      .map(p => { const mm = m.byId.get(p.id), v = rosValue(p, f); return mm ? { p, v, t: timingOf(mm, v) } : null; })
      .filter(r => r && r.v.perGame > rosValue(need.p, f).perGame + 1)
      .sort((a, b) => (b.t.k === "buy") - (a.t.k === "buy") || a.v.trade - b.v.trade).slice(0, 3);
    targets = `<div class="hub-targets"><h3>Upgrade your ${esc(need.pos)} spot</h3>
      <p class="muted" style="margin:0 0 8px">${esc(need.p.name)} is ${need.rank < 99 ? `${need.pos}${need.rank} this week` : "out this week"}, your weakest starting spot. Targets who'd start for you:</p>
      ${cands.length ? `<ul class="hub-tips">${cands.map(c => { const offer = mine.slice().sort((x, y) => Math.abs(x.v.trade - c.v.trade) - Math.abs(y.v.trade - c.v.trade))[0];
          return `<li><b>${plink(c.p)}</b> <small class="muted">${c.p.pos} · ${esc(c.p.team)} · ${f1(c.v.perGame)} pts/g rest of season${c.t.k === "buy" ? ` · <span class="tag good">Buy low</span>` : ""}</small>
            <span>${offer ? `Offer ${esc(offer.p.name)} (value ${f1(offer.v.trade)} vs ${f1(c.v.trade)}).` : ""}${isP ? ` <button type="button" class="link-btn" data-action="hubTry" data-give="${offer ? esc(offer.p.id) : ""}" data-get="${esc(c.p.id)}">Try this trade</button>` : ""}</span></li>`; }).join("")}</ul>`
        : `<p class="muted">No clear upgrades available right now.</p>`}</div>`;
  }
  const showSells = isP ? sells : sells.slice(0, 1);
  const giveChips = team.map(p => `<button type="button" class="chip${hub.giveIds.includes(p.id) ? " on" : ""}" data-action="hubGive" data-id="${esc(p.id)}"${isP ? "" : " disabled"}>${esc(lastName(p.name))} <small>${p.pos}</small></button>`).join("");
  const getChips = get.map(p => `<button type="button" class="chip on" data-action="hubGetRm" data-id="${esc(p.id)}">${esc(lastName(p.name))} <small>${p.pos}</small> ×</button>`).join("");
  return `<section class="section hub-sec" id="hub-trade">
    <div class="section-head"><h2>Trade</h2><span class="pro-badge">PRO</span></div>
    <div class="hub-trade">
      <div class="panel panel-pad"><h3>Trade builder</h3>
        <div class="field"><span class="hub-lbl">You give <small class="muted">(tap players)</small></span><div class="roster-chips">${giveChips || `<span class="muted">Link your team first.</span>`}</div></div>
        <div class="field"><label for="proGet">You get <small class="muted">(add one or more)</small></label><input id="proGet" type="search" list="playerList" autocomplete="off" placeholder="Type any player"${isP ? "" : " disabled"}>
          ${getChips ? `<div class="roster-chips" style="margin-top:6px">${getChips}</div>` : ""}</div>
        ${isP ? check || `<p class="muted" style="margin:0">Add who you'd get back to see the verdict and what it does to your lineup.</p>`
          : `${lockStrip("Build multi-player trades and see your lineup before and after with Pro.")}`}
        ${isP ? targets : need ? `<div class="blurred" aria-hidden="true" inert>${blurHtml(targets)}</div>` : ""}
      </div>
      <div class="panel panel-pad"><h3>Sell high</h3>${showSells.length ? `<ul class="hub-tips">${showSells.map(tip).join("")}</ul>` : `<p class="muted">Nobody on your team is at a peak right now.</p>`}
        ${!isP && sells.length > 1 ? lockStrip(`${sells.length - 1} more sell-high tip${sells.length - 1 === 1 ? "" : "s"} for your team.`) : ""}
        <h3>Don't sell low</h3>${isP ? (holds.length ? `<ul class="hub-tips">${holds.map(tip).join("")}</ul>` : `<p class="muted">No one on your team is undervalued right now.</p>`)
          : `<ul class="hub-tips blurred" aria-hidden="true" inert><li><b>••••• •••••</b><span>scoring just •.• over his last 3; a soft stretch is coming.</span></li></ul>`}</div>
    </div></section>`;
}

function renderPro() {
  if (sb && !account.ready) { $("#page").innerHTML = `<p class="loading">Loading…</p>`; return; }
  if (signedIn() && !account.loaded) { $("#page").innerHTML = `<p class="loading">Loading…</p>`; return; }
  if (!pro.returnChecked) { pro.returnChecked = true; proCheckoutReturn(); }
  const isP = isPro();
  const r = roster(), set = slotSet(r.cloud ? (r.team ? r.team.lineup_format : "standard") : store.get("tsm-slots", "standard"));
  let players = r.ids.map(id => byId.get(id)).filter(Boolean);
  // No team linked yet: show the example team so people can see what the dashboard looks like.
  const example = !players.length || r.example;
  if (!players.length) players = exampleRoster();
  const { lineup, bench } = optimize(players, set.slots);
  const ordered = [...lineup.filter(x => x.p).map(x => ({ p: x.p, slot: x.slot })), ...bench.map(x => ({ p: x.p, slot: "BN" }))];
  const linked = typeof linkedLeague === "function" ? linkedLeague() : null;
  const teamName = example ? "Example team" : r.cloud && r.team ? r.team.name : linked ? linked.name : "My Team";
  const f = state.fmt;
  const calls = ordered.map(x => proCall(x.p, f));
  const total = lineup.reduce((s, x) => s + (x.p && !unavailable(x.p) ? x.proj : 0), 0);
  const hurt = ordered.filter(x => x.p.inj || unavailable(x.p)).length;
  const summary = ordered.length ? `<section class="pro-summary">
      <div class="tile panel"><span class="k">Projected lineup</span><span class="v">${f1(total)}</span><span class="s">points this week</span></div>
      <div class="tile panel"><span class="k">Start calls</span><span class="v">${calls.filter(c => c.call === "Start").length}</span><span class="s">of ${ordered.length} players</span></div>
      <div class="tile panel"><span class="k">Hot</span><span class="v">${ordered.filter(x => { const m = playerModel(f).byId.get(x.p.id); return m && formOf(m).k === "hot"; }).length}</span><span class="s">players heating up</span></div>
      <div class="tile panel"><span class="k">Injuries</span><span class="v">${hurt}</span><span class="s">on the report or out</span></div>
    </section>` : "";
  const FREE = 2;
  const cards = ordered.length ? ordered.map((x, i) => (isP || i < FREE ? proCard(x.p, x.slot) : lockedCard(x.p))).join("")
    : `<div class="panel panel-pad empty">Link your fantasy team to fill this page. <a class="btn small primary" href="#my-team">Link a team on My Team</a></div>`;
  $("#page").innerHTML = `
    <section class="pro-hero">
      <span class="pro-badge big">PRO</span>
      <h1>Sports Mattress Pro</h1>
      <p>Your whole fantasy team, every stat that matters, our sports betting picks and preseason draft kits. ${isP ? "You're Pro. Thanks for the support!" : "One upgrade unlocks all of it."}</p>
      ${isP && pro.sub ? `<div class="row-actions"><button type="button" class="btn ghost" data-action="proPortal">Manage subscription</button></div>` : ""}
      ${hubNav()}
    </section>
    ${pro.checking ? `<div class="panel panel-pad off-note">Finishing your upgrade…</div>` : ""}
    ${isP ? "" : proPlans()}
    ${hubBetting(isP)}
    <section class="section hub-sec" id="hub-team">
      <div class="section-head"><h2>${esc(teamName)}</h2><span class="muted">${ordered.length ? `Week ${D.week} · ${esc(fmtLabel())}${isP ? "" : ` · preview: ${Math.min(FREE, ordered.length)} of ${ordered.length} players`}` : ""}</span></div>
      ${example ? `<div class="panel panel-pad link-cta"><span><b>This is an example team.</b> <span class="muted">Link your fantasy team (Sleeper, ESPN, Yahoo or paste) and this page fills in with your players.</span></span><a class="btn small primary" href="#my-team">Link your team</a></div>` : ""}
      ${r.cloud && account.teams.length > 1 ? `<div class="field" style="max-width:320px;margin-bottom:10px"><label for="teamPick">Team</label><select id="teamPick">${account.teams.map(x => `<option value="${x.id}"${r.team && x.id === r.team.id ? " selected" : ""}>${esc(x.name)}</option>`).join("")}</select></div>` : ""}
      ${isP ? summary : ""}
      <div class="pcards">${cards}</div>
    </section>
    ${hubStartSit(isP, lineup, bench)}
    ${hubTrade(isP, ordered.map(x => x.p), lineup, set.slots)}
    ${isP ? "" : `<div id="proBuy2">${proPlans("compact")}</div>`}`;
  cleanLinks($("#page"));
}
Object.assign(ACTIONS, {
  proBuy: el => proBuy(el.dataset.plan),
  proPortal: () => proPortal(),
  proScroll: () => { const t = document.querySelector(".pro-offer"); if (t) t.scrollIntoView({ behavior: "smooth", block: "start" }); },
  proJump: el => { const t = document.getElementById(el.dataset.to); if (t) t.scrollIntoView({ behavior: "smooth", block: "start" }); },
  hubPick: el => {
    const p = byId.get(el.dataset.id); if (!p || (hub.a && hub.a.id === p.id) || (hub.b && hub.b.id === p.id)) return;
    hub.turn = !hub.turn; if (hub.turn) hub.b = p; else hub.a = p; render();
  },
  hubTradeFull: () => { if (!(hub.giveIds || []).length || !(hub.getIds || []).length) return; store.set("tsm-trade", { give: hub.giveIds, get: hub.getIds }); navigate("trade"); render(); },
  hubGive: el => { hub.touched = true; const id = el.dataset.id; hub.giveIds = (hub.giveIds || []).includes(id) ? hub.giveIds.filter(x => x !== id) : [...(hub.giveIds || []), id].slice(0, 6); render(); },
  hubGetRm: el => { hub.getIds = (hub.getIds || []).filter(x => x !== el.dataset.id); render(); },
  hubLoad: el => { hub.a = byId.get(el.dataset.a) || hub.a; hub.b = byId.get(el.dataset.b) || hub.b; render(); const t = document.getElementById("hub-ss"); if (t) t.scrollIntoView({ behavior: "smooth", block: "start" }); },
  hubTry: el => { hub.touched = true; if (el.dataset.give) hub.giveIds = [el.dataset.give]; hub.getIds = [el.dataset.get]; render(); },
});

// ---------------------------------------------------------------- Gambling: reverse line movement (RLM)
// The system: when a team has more than 65% of the public bets but its line moves in its favor (it should move
// against it), books are taking sharp money on the other side, so we fade the public team at the current number.
// Spreads are stored for the public side (Bengals -5 -> -3 is a move in their favor: the number went up).
const RLM = { minPublic: 65, minMove: 0.5 };
const RLM_HISTORY = { NFL: [384, 322, 31], NCAAF: [704, 402, 20] };   // all-time W-L-P before the site started tracking
const RLM_LAST_BASE = "WWLLWWWLWWW";                       // results before the site started tracking, oldest -> newest
const bet = { games: null, editing: null, error: "" };
const spr = n => (n > 0 ? "+" : "") + (Number.isInteger(+n) ? (+n).toFixed(0) : (+n).toFixed(1)).replace(/^\+?0$/, "PK");
const pctTxt = (w, l) => (w + l ? `${Math.round(w / (w + l) * 1000) / 10}%` : "—");
// A row is either a model game (public side + opening/current line: a spread, or a total for over/under) or a play
// entered directly (manual: pick side + line). Same rules as rlm_results() in the database.
function rlmEval(g) {
  const team = side => (side === "home" ? g.home : g.away);
  const other = side => ({ home: "away", away: "home", over: "under", under: "over" })[side];
  const total = g.market === "total";
  let signal, side, line, move = null;
  if (g.manual) { signal = true; side = g.pick_side; line = +g.pick_line; }
  else {
    move = total && g.public_side === "over" ? +g.open_spread - +g.current_spread : +g.current_spread - +g.open_spread;
    signal = +g.public_bets_pct > RLM.minPublic && move >= RLM.minMove;
    side = other(g.public_side); line = total ? +g.current_spread : -(+g.current_spread);
  }
  const label = sd => (sd === "over" ? "Over" : sd === "under" ? "Under" : team(sd));
  const pick = `${label(side)} ${total ? (+line).toFixed(1).replace(/\.0$/, "") : spr(line)}`;
  const pub = g.public_side ? label(g.public_side) : null;
  let result = null;
  if (g.away_score != null && g.home_score != null) {
    const a = +g.away_score, h = +g.home_score;
    const margin = side === "over" ? a + h - line : side === "under" ? line - (a + h) : side === "home" ? h - a + line : a - h + line;
    result = margin > 0 ? "W" : margin < 0 ? "L" : "P";
  }
  return { move, signal, pub, pick, result, total };
}
async function loadBets(force) {
  if (bet.games && !force) return bet.games;
  bet.games = [];
  if (sb) {
    try {
      const { data, error } = await within(sb.from("betting_games").select("*").order("kickoff", { ascending: false }).limit(500), 8000);
      if (!error && data) bet.games = data;
    } catch (e) { bet.error = "Couldn't load this week's games. Refresh to try again."; }
  }
  return bet.games;
}
function rlmRecord(games, league) {
  let w = 0, l = 0, p = 0;
  games.forEach(g => { if (league && g.league !== league) return; const e = rlmEval(g); if (!e.signal || !e.result) return; if (e.result === "W") w++; else if (e.result === "L") l++; else p++; });
  return { w, l, p };
}
const wlp = (w, l, p) => `${w.toLocaleString("en-US")}-${l.toLocaleString("en-US")}-${p.toLocaleString("en-US")}`;
function kickTxt(iso) { return iso ? new Date(iso).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" }) + " ET" : "TBD"; }

function last10Html(last10) {
  return `<span class="last10" aria-label="Last 10 results, oldest to newest">${last10.map(x => `<i class="${x === "W" ? "w" : "l"}" title="${x === "W" ? "Win" : "Loss"}">${x}</i>`).join("")}</span>`;
}
// Record from graded results: [{league, kickoff, result}] oldest -> newest.
function rlmSummary(results) {
  const rec = { NFL: [...RLM_HISTORY.NFL], NCAAF: [...RLM_HISTORY.NCAAF] };
  let seq = RLM_LAST_BASE;
  results.forEach(r => { if (!rec[r.league]) return; rec[r.league][r.result === "W" ? 0 : r.result === "L" ? 1 : 2]++; if (r.result !== "P") seq += r.result; });
  const last10 = seq.slice(-10).split("");
  return { rec, last10, l10w: last10.filter(x => x === "W").length, l10l: last10.filter(x => x === "L").length };
}
// Profit flat-betting $100 a play at -110: a win pays $90.91, a loss costs $100, a push $0. Shown rounded.
const UNIT = 100, ODDS = -110;
const flatProfit = (w, l) => w * UNIT * 100 / Math.abs(ODDS) - l * UNIT;
function profitBox(w, l, p, l10w, l10l) {
  const approx = (n, step) => "$" + (Math.round(Math.abs(n) / step) * step).toLocaleString("en-US");
  const line = (n, step) => `<span class="profit-pre">${n >= 0 ? "You'd be up" : "You'd be down"} approximately</span><span class="profit-v ${n >= 0 ? "up" : "down"}">${approx(n, step)}</span>`;
  const all = flatProfit(w, l), last = flatProfit(l10w, l10l);
  return `<section class="panel panel-pad profit">
    <span class="k">If you had bet $${UNIT} a play</span>
    <div class="profit-grid">
      <div><span class="profit-label">All-time</span>${line(all, 100)}<span class="s">${(w + l + p).toLocaleString("en-US")} plays (${p.toLocaleString("en-US")} pushes)</span></div>
      <div><span class="profit-label">Last 10</span>${line(last, 10)}<span class="s">${l10w}-${l10l} over the last 10 plays</span></div>
    </div>
  </section>`;
}
function disciplineBox() {
  return `<section class="panel panel-pad discipline">
    <h2>Gambling is about consistency</h2>
    <p>Pick a bankroll you're willing to lose. Choose a unit of <b>1%, 2% or 3%</b> of it, and bet that same amount on every play. That's how you beat the books long term.</p>
    <p><b>No parlays.</b> Consistency, the same unit every time and this model are what give you the best chance of being successful.</p>
    <p class="muted">Example: a $500 bankroll at 2% is $10 a play, every play, win or lose.</p>
  </section>`;
}
const legalNote = () => `<p class="muted rlm-legal">For entertainment and information only. Past results don't guarantee future results. Must be 21+ and in a state where sports betting is legal. If you or someone you know has a gambling problem, call 1-800-GAMBLER.</p>`;
async function loadPublicResults() {
  if (bet.results) return bet.results;
  bet.results = []; bet.recent = [];
  if (sb) {
    try {
      const [r, rc] = await within(Promise.all([sb.rpc("rlm_results"), sb.rpc("rlm_recent")]), 8000);
      if (!r.error && r.data) bet.results = r.data;
      if (!rc.error && rc.data) bet.recent = rc.data;
    } catch (e) { /* baseline only */ }
  }
  return bet.results;
}
// Recent results: the last 10 graded plays, newest first (only plays tracked on the site).
function recentList(games, admin) {
  const day = d => new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" });
  const items = games.slice(0, 10).map(g => {
    const e = rlmEval(g), cls = e.result === "W" ? "win" : e.result === "L" ? "loss" : "push";
    return `<li class="rr ${cls}">
      <span class="rr-badge" aria-label="${e.result === "W" ? "Win" : e.result === "L" ? "Loss" : "Push"}">${e.result}</span>
      <div class="rr-main"><b>${esc(e.pick)}</b><small>${esc(g.away)} ${g.away_score} @ ${esc(g.home)} ${g.home_score}</small></div>
      <div class="rr-meta"><span class="tag mid">${esc(g.league)}</span><small>${esc(day(g.kickoff || g.created_at))}</small></div>
      ${admin ? `<button type="button" class="link-btn rr-edit" data-action="betEdit" data-id="${g.id}">Edit</button>` : ""}</li>`;
  });
  return `<section class="section recent"><div class="section-head"><h2>Recent results</h2><span class="muted">Last ${Math.min(10, games.length) || 10} plays, newest first</span></div>
    ${items.length ? `<ul class="panel rr-list">${items.join("")}</ul>`
      : `<p class="panel panel-pad empty">Graded plays show up here as games finish, newest first.</p>`}</section>`;
}

function renderGambling() {
  if (sb && !account.ready) { $("#page").innerHTML = `<p class="loading">Loading…</p>`; return; }
  if (!signedIn()) {
    store.set("tsm-return", "sports-betting");
    if (!bet.results) { $("#page").innerHTML = `<p class="loading">Loading…</p>`; loadPublicResults().then(() => { if (state.page === "sports-betting") render(); }); return; }
    const S = rlmSummary(bet.results), w = S.rec.NFL[0] + S.rec.NCAAF[0], l = S.rec.NFL[1] + S.rec.NCAAF[1], pu = S.rec.NFL[2] + S.rec.NCAAF[2];
    $("#page").innerHTML = bettingPublic(S, w, l, pu, "signup");
    cleanLinks($("#page"));
    return;
  }
  // Free accounts: each visit uses one of 5 views (checked by the database). Pro members see everything.
  if (!isPro()) {
    if (bet.access === undefined) {
      bet.access = null; $("#page").innerHTML = `<p class="loading">Loading…</p>`;
      sb.rpc("betting_access").then(({ data }) => { bet.access = data || { allowed: false, used: 5, limit: 5 }; bet.games = null; if (state.page === "sports-betting") render(); });
      return;
    }
    if (bet.access === null) { $("#page").innerHTML = `<p class="loading">Loading…</p>`; return; }
    if (!bet.access.allowed) {
      if (!bet.results) { $("#page").innerHTML = `<p class="loading">Loading…</p>`; loadPublicResults().then(() => { if (state.page === "sports-betting") render(); }); return; }
      const S = rlmSummary(bet.results), w = S.rec.NFL[0] + S.rec.NCAAF[0], l = S.rec.NFL[1] + S.rec.NCAAF[1], pu = S.rec.NFL[2] + S.rec.NCAAF[2];
      $("#page").innerHTML = bettingPublic(S, w, l, pu, "upgrade");
      cleanLinks($("#page"));
      return;
    }
  }
  return renderBettingMembers();
}
// The record, recent results and a locked "Today's plays" (sign up, or upgrade once the free views are used).
function bettingPublic(S, w, l, pu, mode) {
  const lock = mode === "signup"
    ? `<div class="panel panel-pad locked">
          <span class="lock" aria-hidden="true">🔒</span>
          <div><b>Create a free account for limited-time access</b><p>Free accounts get ${5} looks at today's plays. Upgrade to Pro anytime for unlimited picks.</p></div>
          <div class="row-actions"><a class="btn primary" href="#signup">Create a free account</a><a class="btn" href="#login">Log in</a></div>
        </div>`
    : `<div class="panel panel-pad locked">
          <span class="lock" aria-hidden="true">🔒</span>
          <div><b>You've used your 5 free views</b><p>Upgrade to Pro to keep getting today's plays, every day.</p></div>
        </div>${proPlans("compact")}`;
  return `${pageHead("Sports Betting", "Reverse line movement", "A betting model based on reverse line movement.")}
      <div class="panel panel-pad gate">
        <h2>A proven model that wins about 60% of the time</h2>
        <div class="gate-stats">
          <div><span class="k">Last 10</span><span class="v">${S.l10w}-${S.l10l}</span>${last10Html(S.last10)}</div>
          <div><span class="k">All-time (W-L-P)</span><span class="v">${wlp(w, l, pu)}</span><span class="s">${pctTxt(w, l)} · NFL ${wlp(...S.rec.NFL)} · College ${wlp(...S.rec.NCAAF)}</span></div>
        </div>
        ${profitBox(w, l, pu, S.l10w, S.l10l)}
      </div>
      ${recentList(bet.recent || [], false)}
      <section class="section"><div class="section-head"><h2>Today's plays</h2></div>
        ${lock}</section>
      ${disciplineBox()}
      ${legalNote()}`;
}
function renderBettingMembers() {
  const games = bet.games;
  if (!games) { $("#page").innerHTML = `<p class="loading">Loading games…</p>`; loadBets().then(() => { if (state.page === "sports-betting") render(); }); return; }
  const tracked = { NFL: rlmRecord(games, "NFL"), NCAAF: rlmRecord(games, "NCAAF") };
  const all = lg => { const h = RLM_HISTORY[lg], t = tracked[lg]; return [h[0] + t.w, h[1] + t.l, h[2] + t.p]; };
  const [nw, nl, np] = all("NFL"), [cw, cl, cp] = all("NCAAF");
  const now = Date.now();
  const rows = games.map(g => ({ g, e: rlmEval(g) }));
  // Today's plays: games kicking off today (Eastern time). The model runs about an hour before each game.
  const etDay = d => new Date(d).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
  const today = etDay(now);
  const open = rows.filter(r => r.e.result == null && (!r.g.kickoff || etDay(r.g.kickoff) === today));
  const plays = open.filter(r => r.e.signal), watch = open.filter(r => !r.e.signal && +r.g.public_bets_pct > RLM.minPublic);
  const needsScore = account.isAdmin ? rows.filter(r => r.e.result == null && r.e.signal && r.g.kickoff && etDay(r.g.kickoff) < today) : [];
  const graded = rows.filter(r => r.e.signal && r.e.result)
    .sort((a, b) => new Date(b.g.kickoff || b.g.created_at) - new Date(a.g.kickoff || a.g.created_at)).map(r => r.g);
  // Last 10: results from before the site, then every play graded here (oldest -> newest).
  const tracked10 = rows.filter(r => r.e.signal && r.e.result && r.e.result !== "P")
    .sort((a, b) => new Date(a.g.kickoff || a.g.created_at) - new Date(b.g.kickoff || b.g.created_at)).map(r => r.e.result).join("");
  const last10 = (RLM_LAST_BASE + tracked10).slice(-10).split("");
  const l10w = last10.filter(x => x === "W").length, l10l = last10.length - l10w;
  const card = (label, w, l, p, sub) => `<div class="tile panel"><span class="k">${label}</span><span class="v">${wlp(w, l, p)}</span><span class="s">${pctTxt(w, l)}${sub ? ` · ${sub}` : ""}</span></div>`;
  const lineTxt = (g, n) => (g.market === "total" ? (+n).toFixed(1).replace(/\.0$/, "") : spr(n));
  const playRow = ({ g, e }) => `<tr>
      <td><span class="tag mid">${esc(g.league)}</span></td><td>${esc(kickTxt(g.kickoff))}</td>
      <td>${esc(g.away)} @ ${esc(g.home)}</td>
      <td>${e.pub && (g.public_bets_pct != null || g.public_money_pct != null)
        ? `<b>${esc(e.pub)}</b> ${[g.public_bets_pct != null ? `${Math.round(g.public_bets_pct)}% bets` : "", g.public_money_pct != null ? `${Math.round(g.public_money_pct)}% money` : ""].filter(Boolean).join(" · ")}`
        : `<span class="muted">—</span>`}</td>
      <td>${g.open_spread != null && g.current_spread != null ? `${esc(e.pub || "")} ${lineTxt(g, g.open_spread)} → ${lineTxt(g, g.current_spread)}` : `<span class="muted">—</span>`}</td>
      <td class="rlm-play">${e.signal ? `<b>${esc(e.pick)}</b>` : `<span class="muted">No move yet</span>`}</td>
      ${account.isAdmin ? `<td><button type="button" class="btn small" data-action="betEdit" data-id="${g.id}">Edit</button></td>` : ""}</tr>`;
  const head = cols => `<thead><tr>${cols.map(c => `<th scope="col">${c}</th>`).join("")}${account.isAdmin ? `<th scope="col"></th>` : ""}</tr></thead>`;
  $("#page").innerHTML = `
    ${!isPro() && bet.access ? `<div class="panel panel-pad free-meter"><span><b>Free preview:</b> view ${bet.access.used} of ${bet.access.limit}. ${bet.access.limit - bet.access.used > 0 ? `${bet.access.limit - bet.access.used} left.` : "This is your last one."}</span><a class="btn small primary" href="#pro">Upgrade to Pro</a></div>` : ""}
    <div class="pro-head">${pageHead("Sports Betting", "Reverse line movement", "A betting model based on reverse line movement.")}
      ${account.isAdmin ? `<button type="button" class="btn primary" data-action="betNew">Add a game</button>` : ""}</div>
    ${bet.editing ? betForm() : ""}
    <section class="rlm-tiles">
      ${card("All-time (W-L-P)", nw + cw, nl + cl, np + cp, "NFL + college")}${card("NFL", nw, nl, np)}${card("College football", cw, cl, cp)}
      <div class="tile panel"><span class="k">Last 10</span><span class="v">${l10w}-${l10l}</span>${last10Html(last10)}</div>
    </section>
    ${profitBox(nw + cw, nl + cl, np + cp, l10w, l10l)}
    ${recentList(graded, account.isAdmin)}
    ${bet.error ? `<p class="auth-msg bad">${esc(bet.error)}</p>` : ""}
    <section class="section"><div class="section-head"><h2>Today's plays</h2><span class="muted">${plays.length} play${plays.length === 1 ? "" : "s"}</span></div>
      ${plays.length ? `<div class="table-box"><table class="rlm-table">${head(["League", "Kickoff", "Game", "Public side", "Line move", "Play"])}<tbody>${plays.map(playRow).join("")}</tbody></table></div>`
        : `<p class="panel panel-pad empty">No plays yet today. We run the model about an hour before kickoff, so check back closer to game time.</p>`}</section>
    ${watch.length ? `<section class="section"><div class="section-head"><h2>Watching</h2><span class="muted">Heavy public side, no move yet</span></div>
      <div class="table-box"><table class="rlm-table">${head(["League", "Kickoff", "Game", "Public side", "Line move", "Play"])}<tbody>${watch.map(playRow).join("")}</tbody></table></div></section>` : ""}
    ${needsScore.length ? `<section class="section"><div class="section-head"><h2>Needs a final score</h2><span class="muted">Only you see this. Tap Edit and enter the score to grade it.</span></div>
      <div class="table-box"><table class="rlm-table">${head(["League", "Kickoff", "Game", "Public side", "Line move", "Play"])}<tbody>${needsScore.map(playRow).join("")}</tbody></table></div></section>` : ""}
    ${disciplineBox()}
    ${legalNote()}`;
  cleanLinks($("#page"));
}
function betForm() {
  const g = bet.editing, v = k => (g[k] == null ? "" : esc(String(g[k])));
  const local = g.kickoff ? new Date(new Date(g.kickoff).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "";
  return `<form class="panel panel-pad bet-form" id="betForm" novalidate>
    <h2>${g.id ? "Edit game" : "Add a game"}</h2>
    <div class="bet-grid">
      <div class="field"><label for="bgLeague">League</label><select id="bgLeague">${["NFL", "NCAAF"].map(x => `<option${g.league === x ? " selected" : ""}>${x}</option>`).join("")}</select></div>
      <div class="field"><label for="bgKick">Kickoff</label><input id="bgKick" type="datetime-local" value="${local}"></div>
      <div class="field"><label for="bgAway">Away team</label><input id="bgAway" type="text" maxlength="40" value="${v("away")}"></div>
      <div class="field"><label for="bgHome">Home team</label><input id="bgHome" type="text" maxlength="40" value="${v("home")}"></div>
      <div class="field"><label for="bgMode">Entry</label><select id="bgMode"><option value="model"${g.manual ? "" : " selected"}>Model: public % and line move</option><option value="manual"${g.manual ? " selected" : ""}>Direct play</option></select></div>
      <div class="field"><label for="bgMarket">Bet</label><select id="bgMarket"><option value="spread"${g.market !== "total" ? " selected" : ""}>Spread</option><option value="total"${g.market === "total" ? " selected" : ""}>Total (over/under)</option></select></div>
    </div>
    <div class="bet-grid" data-mode="manual"${g.manual ? "" : " hidden"}>
      <div class="field"><label for="bgPick">Pick</label><select id="bgPick">${[["away", "Away team"], ["home", "Home team"], ["over", "Over"], ["under", "Under"]].map(([k, l]) => `<option value="${k}"${g.pick_side === k ? " selected" : ""}>${l}</option>`).join("")}</select></div>
      <div class="field"><label for="bgPickLine">Line <small class="muted">(spread for the pick, or the total)</small></label><input id="bgPickLine" type="number" step="0.5" value="${v("pick_line")}" placeholder="42.5"></div>
    </div>
    <p class="muted bet-note" data-mode="manual"${g.manual ? "" : " hidden"}>Public side and line move are optional for a direct play; they're shown in the table.</p>
    <div class="bet-grid">
      <div class="field"><label for="bgSide">Public side</label><select id="bgSide">${[["away", "Away team"], ["home", "Home team"], ["over", "Over"], ["under", "Under"]].map(([k, l]) => `<option value="${k}"${g.public_side === k ? " selected" : ""}>${l}</option>`).join("")}</select></div>
      <div class="field"><label for="bgBets">Public bets %</label><input id="bgBets" type="number" min="0" max="100" step="1" value="${v("public_bets_pct")}"></div>
      <div class="field"><label for="bgMoney">Public money % <small class="muted">(optional)</small></label><input id="bgMoney" type="number" min="0" max="100" step="1" value="${v("public_money_pct")}"></div>
      <div class="field"><label for="bgOpen">Opening line <small class="muted">(public side's spread, or the total)</small></label><input id="bgOpen" type="number" step="0.5" value="${v("open_spread")}" placeholder="-5"></div>
      <div class="field"><label for="bgCur">Current line</label><input id="bgCur" type="number" step="0.5" value="${v("current_spread")}" placeholder="-3"></div>
      <div class="field"><label for="bgSrc">Source <small class="muted">(optional)</small></label><input id="bgSrc" type="text" maxlength="120" value="${v("source")}" placeholder="Where the splits came from"></div>
    </div>
    <div class="bet-grid">
      <div class="field"><label for="bgAs">Final: away score</label><input id="bgAs" type="number" min="0" value="${v("away_score")}"></div>
      <div class="field"><label for="bgHs">Final: home score</label><input id="bgHs" type="number" min="0" value="${v("home_score")}"></div>
    </div>
    <p class="auth-msg" id="betMsg" role="alert"></p>
    <div class="row-actions"><button type="submit" class="btn primary">Save</button><button type="button" class="btn" data-action="betCancel">Cancel</button>
      ${g.id ? `<button type="button" class="btn danger-ghost" data-action="betDelete" data-id="${g.id}">Delete</button>` : ""}</div>
  </form>`;
}
document.addEventListener("change", e => {
  if (e.target.id !== "bgMode") return;
  document.querySelectorAll("#betForm [data-mode]").forEach(el => { el.hidden = el.dataset.mode !== e.target.value; });
});
async function onBetSubmit(e) {
  if (e.target.id !== "betForm") return;
  const num = id => { const x = $(id).value.trim(); return x === "" ? null : Number(x); };
  const row = { league: $("#bgLeague").value, kickoff: $("#bgKick").value ? new Date($("#bgKick").value).toISOString() : null,
    away: $("#bgAway").value.trim(), home: $("#bgHome").value.trim(), away_score: num("#bgAs"), home_score: num("#bgHs") };
  const manual = $("#bgMode").value === "manual", market = $("#bgMarket").value;
  Object.assign(row, { manual, market }, manual
    ? { pick_side: $("#bgPick").value, pick_line: num("#bgPickLine"), public_side: $("#bgSide").value, public_bets_pct: num("#bgBets"),
        public_money_pct: num("#bgMoney"), open_spread: num("#bgOpen"), current_spread: num("#bgCur"), source: $("#bgSrc").value.trim() || null }
    : { pick_side: null, pick_line: null, public_side: $("#bgSide").value, public_bets_pct: num("#bgBets"), public_money_pct: num("#bgMoney"),
        open_spread: num("#bgOpen"), current_spread: num("#bgCur"), source: $("#bgSrc").value.trim() || null });
  const msg = $("#betMsg"), say = t => { msg.textContent = t; msg.className = "auth-msg bad"; };
  if (!row.away || !row.home) return say("Add both teams.");
  const ou = s => s === "over" || s === "under";
  if (manual) {
    if (row.pick_line == null) return say("Add the line for the pick.");
    if (ou(row.pick_side) !== (market === "total")) return say(market === "total" ? "For a total, pick Over or Under." : "For a spread, pick the away or home team.");
    if (row.public_bets_pct == null && row.public_money_pct == null && row.open_spread == null) row.public_side = null;
    else if (ou(row.public_side) !== (market === "total")) return say(market === "total" ? "For a total, the public side is Over or Under." : "For a spread, the public side is the away or home team.");
  } else {
    if (row.public_bets_pct == null || row.open_spread == null || row.current_spread == null) return say("Public bets %, opening and current line are required.");
    if (ou(row.public_side) !== (market === "total")) return say(market === "total" ? "For a total, the public side is Over or Under." : "For a spread, the public side is the away or home team.");
  }
  const id = bet.editing.id;
  const { error } = id ? await sb.from("betting_games").update(row).eq("id", id) : await sb.from("betting_games").insert(row);
  if (error) return say(friendlyError(error));
  bet.editing = null; bet.results = null; bet.recent = null; await loadBets(true); toast("Saved"); render();
}
Object.assign(ACTIONS, {
  betNew: () => { bet.editing = { league: "NFL", public_side: "home", market: "spread" }; render(); window.scrollTo(0, 0); },
  betEdit: el => { bet.editing = { ...(bet.games || []).find(g => g.id === el.dataset.id) }; render(); window.scrollTo(0, 0); },
  betCancel: () => { bet.editing = null; render(); },
  betDelete: async el => {
    if (el.dataset.sure !== "1") { el.dataset.sure = "1"; el.textContent = "Tap again to delete"; return; }
    const { error } = await sb.from("betting_games").delete().eq("id", el.dataset.id);
    if (error) return toast(friendlyError(error), "bad");
    bet.editing = null; bet.results = null; bet.recent = null; await loadBets(true); toast("Deleted"); render();
  },
});

// Editor inputs: toolbar, uploads and the auto address.
document.addEventListener("click", e => { const b = e.target.closest("[data-md]"); if (b) { e.preventDefault(); mdInsert(b.dataset.md); } });
document.addEventListener("change", async e => {
  if (e.target.id === "peCover" && e.target.files[0]) {
    editorValues(); toast("Uploading cover…");
    const url = await uploadImage(e.target.files[0], "covers"); if (url) { blog.editing.cover_url = url; render(); toast("Cover uploaded"); }
  }
  if (e.target.id === "peImage" && e.target.files[0]) {
    toast("Uploading image…");
    const url = await uploadImage(e.target.files[0], "images");
    const ta = $("#peBody");
    if (url && ta) { ta.setRangeText(`\n![](${url})\n`, ta.selectionStart, ta.selectionEnd, "end"); toast("Image added"); }
  }
});
document.addEventListener("input", e => {
  if (e.target.id === "peTitle" && blog.editing && !blog.editing.id) { const s = $("#peSlug"); if (s && !s.dataset.touched) s.value = slugify(e.target.value); }
  if (e.target.id === "peSlug") e.target.dataset.touched = "1";
});
})();
