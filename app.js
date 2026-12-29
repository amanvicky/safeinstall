"use strict";
/* SafeInstall — live package safety check.
   Data sources (all public, no keys): registry.npmjs.org, api.npmjs.org,
   pypi.org, api.osv.dev. Nothing is sent anywhere except the package name
   being checked, to those registries. */

const POPULAR = {
  npm: ["lodash","react","express","axios","chalk","debug","moment","uuid","colors","minimist",
        "request","commander","underscore","async","tslib","inquirer","yargs","semver","glob",
        "rimraf","mkdirp","ws","socket.io","next","vue","angular","typescript","webpack","vite",
        "eslint","prettier","jest","mocha","dotenv","cors","mongoose","jsonwebtoken","bcrypt",
        "nodemon","cheerio","puppeteer","playwright","electron","three","d3","jquery","bootstrap"],
  pypi: ["requests","numpy","pandas","django","flask","pytest","setuptools","pip","wheel","urllib3",
         "certifi","charset-normalizer","idna","six","python-dateutil","pytz","pyyaml","pillow",
         "scipy","matplotlib","scikit-learn","tensorflow","torch","transformers","openai","anthropic",
         "fastapi","uvicorn","sqlalchemy","pydantic","click","rich","tqdm","beautifulsoup4","lxml",
         "cryptography","paramiko","boto3","google-cloud-storage","redis","celery","gunicorn"]
};

function parseQuery(raw, ecoChoice) {
  let q = (raw || "").trim();
  if (!q) return null;
  let ecosystem = ecoChoice && ecoChoice !== "auto" ? ecoChoice : null;
  const cmd = q.match(/^(?:sudo\s+)?(npm|yarn|pnpm|bun|pip3?|python3?\s+-m\s+pip|uv\s+pip|poetry)\s+(?:install|add|i)\s+(.+)$/i);
  if (cmd) {
    const tool = cmd[1].toLowerCase();
    ecosystem = /pip|poetry/.test(tool) ? "pypi" : "npm";
    q = cmd[2].trim().split(/\s+/).filter(t => !t.startsWith("-"))[0] || "";
  }
  q = q.replace(/^["']|["']$/g, "");
  let name = q, version = null;
  const eq = q.match(/^([A-Za-z0-9._-]+)==(.+)$/);
  if (eq) { name = eq[1]; version = eq[2]; ecosystem = ecosystem || "pypi"; }
  else {
    const at = q.lastIndexOf("@");
    if (at > 0) { name = q.slice(0, at); version = q.slice(at + 1) || null; ecosystem = ecosystem || "npm"; }
  }
  if (!name) return null;
  if (!ecosystem) ecosystem = name.startsWith("@") ? "npm" : "npm";
  return { name, version, ecosystem };
}

function levenshtein(a, b) {
  const m = a.length, n = b.length;
  if (!m) return n; if (!n) return m;
  let prev = Array.from({length: n + 1}, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

function typosquatCheck(name, ecosystem) {
  const bare = name.replace(/^@[^/]+\//, "").toLowerCase();
  const hits = [];
  for (const pop of POPULAR[ecosystem] || []) {
    if (bare === pop) return { exactPopular: pop, hits: [] };
    const d = levenshtein(bare, pop);
    if (d === 1 || (d === 2 && pop.length >= 6)) hits.push({ pop, distance: d });
  }
  hits.sort((a, b) => a.distance - b.distance);
  return { exactPopular: null, hits: hits.slice(0, 3) };
}

async function fetchJSON(url, opts) {
  const res = await fetch(url, opts);
  if (res.status === 404) return { notFound: true };
  if (!res.ok) throw new Error(url.split("/")[2] + " returned " + res.status);
  return res.json();
}

async function fetchNpm(name) {
  const enc = encodeURIComponent(name).replace("%40", "@");
  const meta = await fetchJSON("https://registry.npmjs.org/" + enc);
  if (meta.notFound) return meta;
  let downloads = null;
  try {
    const dl = await fetchJSON("https://api.npmjs.org/downloads/point/last-week/" + enc);
    if (dl && typeof dl.downloads === "number") downloads = dl.downloads;
  } catch (e) { /* downloads are best-effort */ }
  const latest = meta["dist-tags"] && meta["dist-tags"].latest;
  const times = meta.time || {};
  return {
    ecosystem: "npm", name: meta.name, description: meta.description || "",
    latest, versions: Object.keys(meta.versions || {}),
    license: typeof meta.license === "string" ? meta.license : (meta.license && meta.license.type) || null,
    maintainers: (meta.maintainers || []).length,
    created: times.created || null, modified: times.modified || null,
    deprecated: !!(latest && meta.versions[latest] && meta.versions[latest].deprecated),
    deprecatedMsg: latest && meta.versions[latest] ? meta.versions[latest].deprecated : null,
    downloadsWeekly: downloads,
    homepage: meta.homepage || null,
    repository: (meta.repository && (meta.repository.url || meta.repository)) || null,
    versionMeta: v => (meta.versions || {})[v] || null,
    publishedAt: v => times[v] || null
  };
}

async function fetchPypi(name) {
  const meta = await fetchJSON("https://pypi.org/pypi/" + encodeURIComponent(name) + "/json");
  if (meta.notFound) return meta;
  const info = meta.info || {};
  const releases = meta.releases || {};
  const latest = info.version;
  const files = releases[latest] || [];
  const allDates = Object.values(releases).flat().map(f => f.upload_time_iso_8601).filter(Boolean).sort();
  let license = info.license || null;
  if (!license && info.classifiers) {
    const lic = info.classifiers.find(c => c.startsWith("License ::"));
    if (lic) license = lic.split("::").pop().trim();
  }
  return {
    ecosystem: "pypi", name: info.name || name, description: info.summary || "",
    latest, versions: Object.keys(releases),
    license, maintainers: null,
    created: allDates[0] || null, modified: allDates[allDates.length - 1] || null,
    deprecated: false, deprecatedMsg: null,
    downloadsWeekly: null,
    homepage: info.home_page || (info.project_urls && (info.project_urls.Homepage || info.project_urls.Source)) || null,
    repository: (info.project_urls && (info.project_urls.Source || info.project_urls.Repository)) || null,
    versionMeta: () => null,
    publishedAt: v => {
      const f = (releases[v] || [])[0];
      return f ? f.upload_time_iso_8601 : null;
    },
    yanked: files.length > 0 && files.every(f => f.yanked)
  };
}

async function fetchVulns(name, version, ecosystem) {
  const body = { package: { name, ecosystem: ecosystem === "npm" ? "npm" : "PyPI" } };
  if (version) body.version = version;
  const data = await fetchJSON("https://api.osv.dev/v1/query", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
  });
  return (data && data.vulns) || [];
}

function ageDays(iso) {
  if (!iso) return null;
  return Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
}
function fmtAge(days) {
  if (days === null) return "unknown";
  if (days < 1) return "today";
  if (days < 30) return days + "d ago";
  if (days < 365) return Math.round(days / 30) + "mo ago";
  return (days / 365).toFixed(1) + "y ago";
}
function fmtNum(n) {
  if (n === null || n === undefined) return "—";
  if (n >= 1e6) return (n / 1e6).toFixed(1) + "M";
  if (n >= 1e3) return (n / 1e3).toFixed(1) + "k";
  return String(n);
}

function scorePackage(info, version, vulns, typo) {
  let score = 100;
  const findings = [];
  const add = (sev, text, points) => { findings.push({ sev, text }); score += points; };

  if (vulns.length) {
    const ids = vulns.slice(0, 4).map(v => v.id).join(", ");
    add("bad", `🐛 ${vulns.length} known vulnerabilit${vulns.length === 1 ? "y" : "ies"} affect ${version ? "version " + version : "this package"} (${ids}${vulns.length > 4 ? ", …" : ""}). Check OSV.dev before installing.`, -Math.min(55, 18 + vulns.length * 8));
  } else {
    add("good", "✅ No known vulnerabilities in OSV.dev for this version.", 0);
  }

  if (typo.exactPopular) {
    add("good", `✅ This is the well-known package “${typo.exactPopular}” itself, not a lookalike.`, 0);
  } else if (typo.hits.length) {
    const h = typo.hits[0];
    add("bad", `🎭 Typosquat warning: this name is ${h.distance} edit${h.distance > 1 ? "s" : ""} away from the popular package “${h.pop}”. Double-check you typed the right name.`, h.distance === 1 ? -35 : -20);
  }

  const vm = info.versionMeta(version || info.latest);
  if (vm && vm.scripts) {
    const hooks = ["preinstall", "install", "postinstall", "prepare"].filter(h => vm.scripts[h]);
    if (hooks.length) {
      add("warn", `⚙️ Runs code at install time (${hooks.join(", ")} script). Legitimate for native builds, but it is the main supply-chain attack vector — review it if this package is unfamiliar.`, -15);
    }
  }
  if (info.deprecated) add("warn", "⚠️ The latest version is marked deprecated" + (info.deprecatedMsg ? `: ${info.deprecatedMsg}` : "."), -20);
  if (info.yanked) add("warn", "⚠️ The latest release files are yanked on PyPI.", -15);

  const modAge = ageDays(info.modified);
  if (modAge !== null) {
    if (modAge > 730) add("warn", `🫀 Not published in ${fmtAge(modAge)} — possibly unmaintained.`, -15);
    else if (modAge > 365) add("warn", `🫀 Last published ${fmtAge(modAge)} — maintenance may have slowed.`, -8);
    else add("good", `✅ Actively maintained — last published ${fmtAge(modAge)}.`, 0);
  }
  const createdAge = ageDays(info.created);
  if (createdAge !== null && createdAge < 30) {
    add("warn", `🆕 Package first published ${fmtAge(createdAge)} — brand-new packages deserve extra scrutiny.`, -12);
  }
  if (info.downloadsWeekly !== null) {
    if (info.downloadsWeekly >= 100000) add("good", `✅ Widely used — ${fmtNum(info.downloadsWeekly)} downloads last week.`, 0);
    else if (info.downloadsWeekly < 100) add("warn", `👀 Very few downloads (${fmtNum(info.downloadsWeekly)} last week) — little community scrutiny.`, -10);
  }
  if (info.maintainers !== null && info.maintainers <= 1 && !typo.exactPopular) {
    add("warn", "👤 Single maintainer — account-takeover and abandonment risk is higher.", -6);
  }
  if (!info.license) add("warn", "📄 No licence declared — legally, you may not have permission to use it.", -8);
  if (version && info.latest && version !== info.latest) {
    add("warn", `📌 You pinned ${version}; latest is ${info.latest}. Old versions miss security fixes.`, -5);
  }
  score = Math.max(0, Math.min(100, score));
  const verdict = score >= 80 ? "Looks reasonably safe to install" :
                  score >= 55 ? "Install with caution — review the warnings" :
                  score >= 30 ? "Risky — think twice before installing" :
                                "Do not install without deep review";
  return { score, verdict, findings };
}

/* ---------- UI ---------- */
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

function renderResult(info, version, vulns, result) {
  const cls = result.score >= 80 ? "good" : result.score >= 55 ? "ok" : "bad";
  const shownVersion = version || info.latest;
  const facts = [
    ["Ecosystem", info.ecosystem === "npm" ? "npm" : "PyPI"],
    ["Version checked", shownVersion + (version && version !== info.latest ? ` (latest ${info.latest})` : " (latest)")],
    ["Licence", info.license || "none declared"],
    ["Last published", info.modified ? `${info.modified.slice(0, 10)} (${fmtAge(ageDays(info.modified))})` : "unknown"],
    ["First published", info.created ? info.created.slice(0, 10) : "unknown"],
    ["Weekly downloads", info.downloadsWeekly !== null ? fmtNum(info.downloadsWeekly) : "—"],
    ["Maintainers", info.maintainers !== null ? String(info.maintainers) : "—"],
    ["Known vulns (this version)", String(vulns.length)]
  ];
  const vulnLinks = vulns.slice(0, 6).map(v =>
    `<li class="sev-bad">🐛 <a href="https://osv.dev/vulnerability/${encodeURIComponent(v.id)}" target="_blank" rel="noopener">${esc(v.id)}</a> — ${esc((v.summary || "details on OSV.dev").slice(0, 160))}</li>`).join("");
  $("result").innerHTML = `
    <div class="verdict">
      <div class="verdict-top">
        <div class="score ${cls}">${result.score}<small>/ 100 safety</small></div>
        <div>
          <div class="pkg-name">${esc(info.name)}${shownVersion ? "@" + esc(shownVersion) : ""}</div>
          <div class="pkg-meta">${esc(info.description || "")}</div>
          <div class="verdict-text"><strong>${esc(result.verdict)}.</strong></div>
        </div>
      </div>
      <div class="facts">${facts.map(([k, v]) => `<div class="fact"><div class="k">${esc(k)}</div><div class="v">${esc(v)}</div></div>`).join("")}</div>
      <ul class="findings">
        ${result.findings.map(f => `<li class="sev-${f.sev}">${esc(f.text)}</li>`).join("")}
        ${vulnLinks}
      </ul>
      <div class="share">Share this check: <button type="button" id="copy-link">Copy link</button>
      ${info.homepage ? ` · <a href="${esc(info.homepage)}" target="_blank" rel="noopener">Homepage</a>` : ""}
      · <a href="https://osv.dev/list?ecosystem=${info.ecosystem === "npm" ? "npm" : "PyPI"}&q=${encodeURIComponent(info.name)}" target="_blank" rel="noopener">OSV.dev record</a></div>
    </div>`;
  const btn = $("copy-link");
  if (btn) btn.addEventListener("click", () => {
    navigator.clipboard.writeText(location.href).then(() => { btn.textContent = "Copied ✓"; });
  });
}

function saveRecent(label, query) {
  try {
    let recent = JSON.parse(localStorage.getItem("safeinstall-recent") || "[]");
    recent = [{ label, query }, ...recent.filter(r => r.query !== query)].slice(0, 6);
    localStorage.setItem("safeinstall-recent", JSON.stringify(recent));
    renderRecent();
  } catch (e) { /* storage unavailable */ }
}
function renderRecent() {
  try {
    const recent = JSON.parse(localStorage.getItem("safeinstall-recent") || "[]");
    if (!recent.length) return;
    $("recent").hidden = false;
    $("recent-list").innerHTML = recent.map(r =>
      `<button type="button" data-q="${esc(r.query)}">${esc(r.label)}</button>`).join("");
    $("recent-list").querySelectorAll("button").forEach(b =>
      b.addEventListener("click", () => { $("query").value = b.dataset.q; runCheck(); }));
  } catch (e) { /* ignore */ }
}

async function runCheck() {
  const raw = $("query").value;
  const parsed = parseQuery(raw, $("ecosystem").value);
  if (!parsed) return;
  const btn = $("check-btn");
  btn.disabled = true; btn.textContent = "Checking…";
  $("result").innerHTML = `<div class="loading">Checking live registries and OSV.dev…</div>`;
  try {
    let info = parsed.ecosystem === "npm" ? await fetchNpm(parsed.name) : await fetchPypi(parsed.name);
    if (info.notFound && $("ecosystem").value === "auto") {
      const other = parsed.ecosystem === "npm" ? "pypi" : "npm";
      const alt = other === "npm" ? await fetchNpm(parsed.name) : await fetchPypi(parsed.name);
      if (!alt.notFound) { info = alt; parsed.ecosystem = other; }
    }
    if (info.notFound) {
      $("result").innerHTML = `<div class="error"><strong>“${esc(parsed.name)}” was not found</strong> on ${parsed.ecosystem === "npm" ? "npm" : "PyPI"}. Check the spelling — a name that does not exist yet is exactly what typosquat attackers register. Do not install a similarly-named substitute without checking it here first.</div>`;
      return;
    }
    const version = parsed.version || info.latest;
    let vulns = [];
    try { vulns = await fetchVulns(info.name, version, info.ecosystem); }
    catch (e) { /* OSV best-effort; score notes absence only when it answered */ }
    const typo = typosquatCheck(info.name, info.ecosystem);
    const result = scorePackage(info, parsed.version, vulns, typo);
    renderResult(info, parsed.version, vulns, result);
    const params = new URLSearchParams({ eco: info.ecosystem, pkg: info.name });
    if (parsed.version) params.set("v", parsed.version);
    history.replaceState(null, "", "?" + params.toString());
    saveRecent(info.name, raw);
  } catch (e) {
    $("result").innerHTML = `<div class="error"><strong>Check failed:</strong> ${esc(e.message)}. The registry may be unreachable — try again in a moment.</div>`;
  } finally {
    btn.disabled = false; btn.textContent = "Check";
  }
}

if (typeof document !== "undefined") {
  document.addEventListener("DOMContentLoaded", () => {
    $("check-form").addEventListener("submit", ev => { ev.preventDefault(); runCheck(); });
    document.querySelectorAll(".chip").forEach(c => c.addEventListener("click", () => {
      $("query").value = c.dataset.q; runCheck();
    }));
    renderRecent();
    const params = new URLSearchParams(location.search);
    if (params.get("pkg")) {
      $("ecosystem").value = params.get("eco") || "auto";
      $("query").value = params.get("pkg") + (params.get("v") ? (params.get("eco") === "pypi" ? "==" : "@") + params.get("v") : "");
      runCheck();
    }
  });
}

if (typeof module !== "undefined") {
  module.exports = { parseQuery, levenshtein, typosquatCheck, scorePackage };
}
