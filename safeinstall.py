#!/usr/bin/env python3
"""SafeInstall CLI — check a package before you install it.

Zero dependencies (standard library only), no API keys.

Usage:
    python3 safeinstall.py requests
    python3 safeinstall.py "pip install django==3.2"
    python3 safeinstall.py --npm lodash
    python3 safeinstall.py --json react@18.2.0

Exit code: 0 = score >= 55, 1 = risky / not found, 2 = usage or network error.
Live data: registry.npmjs.org, api.npmjs.org, pypi.org, api.osv.dev.
"""
import argparse
import json
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone

POPULAR = {
    "npm": ["lodash", "react", "express", "axios", "chalk", "debug", "moment", "uuid",
            "colors", "minimist", "request", "commander", "underscore", "async", "tslib",
            "inquirer", "yargs", "semver", "glob", "rimraf", "ws", "next", "vue", "typescript",
            "webpack", "vite", "eslint", "jest", "dotenv", "cors", "mongoose", "nodemon",
            "puppeteer", "electron", "three", "jquery", "bootstrap"],
    "pypi": ["requests", "numpy", "pandas", "django", "flask", "pytest", "setuptools", "pip",
             "wheel", "urllib3", "certifi", "idna", "six", "pyyaml", "pillow", "scipy",
             "matplotlib", "scikit-learn", "tensorflow", "torch", "transformers", "openai",
             "fastapi", "uvicorn", "sqlalchemy", "pydantic", "click", "rich", "tqdm",
             "beautifulsoup4", "lxml", "cryptography", "paramiko", "boto3", "redis", "celery"],
}


def parse_query(raw, ecosystem=None):
    q = (raw or "").strip()
    if not q:
        return None
    m = re.match(r"^(?:sudo\s+)?(npm|yarn|pnpm|bun|pip3?|python3?\s+-m\s+pip|uv\s+pip|poetry)"
                 r"\s+(?:install|add|i)\s+(.+)$", q, re.I)
    if m:
        tool = m.group(1).lower()
        ecosystem = "pypi" if ("pip" in tool or "poetry" in tool) else "npm"
        tokens = [t for t in m.group(2).split() if not t.startswith("-")]
        q = tokens[0] if tokens else ""
    q = q.strip("\"'")
    name, version = q, None
    eq = re.match(r"^([A-Za-z0-9._-]+)==(.+)$", q)
    if eq:
        name, version = eq.group(1), eq.group(2)
        ecosystem = ecosystem or "pypi"
    elif "@" in q[1:]:
        name, _, version = q.rpartition("@")
        version = version or None
        ecosystem = ecosystem or "npm"
    if not name:
        return None
    return {"name": name, "version": version, "ecosystem": ecosystem or "npm"}


def levenshtein(a, b):
    if not a:
        return len(b)
    if not b:
        return len(a)
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]


def typosquat_check(name, ecosystem):
    bare = re.sub(r"^@[^/]+/", "", name).lower()
    hits = []
    for pop in POPULAR.get(ecosystem, []):
        if bare == pop:
            return {"exact_popular": pop, "hits": []}
        d = levenshtein(bare, pop)
        if d == 1 or (d == 2 and len(pop) >= 6):
            hits.append({"pop": pop, "distance": d})
    hits.sort(key=lambda h: h["distance"])
    return {"exact_popular": None, "hits": hits[:3]}


def fetch_json(url, payload=None):
    data = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request(
        url, data=data,
        headers={"Content-Type": "application/json", "User-Agent": "safeinstall/0.1"})
    try:
        with urllib.request.urlopen(req, timeout=20) as res:
            return json.loads(res.read().decode())
    except urllib.error.HTTPError as e:
        if e.code == 404:
            return {"not_found": True}
        raise


def fetch_npm(name):
    enc = urllib.parse.quote(name, safe="@")
    meta = fetch_json(f"https://registry.npmjs.org/{enc}")
    if meta.get("not_found"):
        return meta
    downloads = None
    try:
        dl = fetch_json(f"https://api.npmjs.org/downloads/point/last-week/{enc}")
        if isinstance(dl.get("downloads"), int):
            downloads = dl["downloads"]
    except Exception:
        pass
    latest = (meta.get("dist-tags") or {}).get("latest")
    times = meta.get("time") or {}
    latest_meta = (meta.get("versions") or {}).get(latest) or {}
    lic = meta.get("license")
    return {
        "ecosystem": "npm", "name": meta.get("name", name),
        "description": meta.get("description", ""), "latest": latest,
        "license": lic if isinstance(lic, str) else (lic or {}).get("type"),
        "maintainers": len(meta.get("maintainers") or []),
        "created": times.get("created"), "modified": times.get("modified"),
        "deprecated": bool(latest_meta.get("deprecated")),
        "downloads_weekly": downloads,
        "_versions": meta.get("versions") or {},
    }


def fetch_pypi(name):
    meta = fetch_json(f"https://pypi.org/pypi/{urllib.parse.quote(name)}/json")
    if meta.get("not_found"):
        return meta
    info = meta.get("info") or {}
    releases = meta.get("releases") or {}
    dates = sorted(f["upload_time_iso_8601"] for files in releases.values()
                   for f in files if f.get("upload_time_iso_8601"))
    license_ = info.get("license")
    if not license_:
        for c in info.get("classifiers") or []:
            if c.startswith("License ::"):
                license_ = c.split("::")[-1].strip()
                break
    latest_files = releases.get(info.get("version")) or []
    return {
        "ecosystem": "pypi", "name": info.get("name", name),
        "description": info.get("summary", ""), "latest": info.get("version"),
        "license": license_, "maintainers": None,
        "created": dates[0] if dates else None,
        "modified": dates[-1] if dates else None,
        "deprecated": False, "downloads_weekly": None,
        "yanked": bool(latest_files) and all(f.get("yanked") for f in latest_files),
        "_versions": {},
    }


def fetch_vulns(name, version, ecosystem):
    body = {"package": {"name": name, "ecosystem": "npm" if ecosystem == "npm" else "PyPI"}}
    if version:
        body["version"] = version
    data = fetch_json("https://api.osv.dev/v1/query", body)
    return data.get("vulns") or []


def age_days(iso):
    if not iso:
        return None
    try:
        dt = datetime.fromisoformat(iso.replace("Z", "+00:00"))
    except ValueError:
        return None
    return (datetime.now(timezone.utc) - dt).days


def score_package(info, version, vulns, typo):
    score, findings = 100, []

    def add(sev, text, points):
        nonlocal score
        findings.append({"severity": sev, "text": text})
        score += points

    shown = version or info["latest"]
    if vulns:
        ids = ", ".join(v["id"] for v in vulns[:4])
        add("bad", f"{len(vulns)} known vulnerabilities affect {shown} ({ids}).",
            -min(55, 18 + len(vulns) * 8))
    else:
        add("good", "No known vulnerabilities in OSV.dev for this version.", 0)
    if typo["exact_popular"]:
        add("good", f"This is the well-known package '{typo['exact_popular']}' itself.", 0)
    elif typo["hits"]:
        h = typo["hits"][0]
        add("bad", f"Typosquat warning: {h['distance']} edit(s) from popular '{h['pop']}'.",
            -35 if h["distance"] == 1 else -20)
    vm = (info.get("_versions") or {}).get(shown) or {}
    hooks = [h for h in ("preinstall", "install", "postinstall", "prepare")
             if (vm.get("scripts") or {}).get(h)]
    if hooks:
        add("warn", f"Runs code at install time ({', '.join(hooks)} script).", -15)
    if info.get("deprecated"):
        add("warn", "Latest version is marked deprecated.", -20)
    if info.get("yanked"):
        add("warn", "Latest release files are yanked on PyPI.", -15)
    mod_age = age_days(info.get("modified"))
    if mod_age is not None:
        if mod_age > 730:
            add("warn", f"Not published in {mod_age // 365}y - possibly unmaintained.", -15)
        elif mod_age > 365:
            add("warn", "Last published over a year ago.", -8)
        else:
            add("good", "Actively maintained (published within the last year).", 0)
    created_age = age_days(info.get("created"))
    if created_age is not None and created_age < 30:
        add("warn", "Brand-new package (first published under 30 days ago).", -12)
    dl = info.get("downloads_weekly")
    if dl is not None:
        if dl >= 100000:
            add("good", f"Widely used ({dl:,} downloads last week).", 0)
        elif dl < 100:
            add("warn", f"Very few downloads ({dl} last week).", -10)
    if info.get("maintainers") is not None and info["maintainers"] <= 1 \
            and not typo["exact_popular"]:
        add("warn", "Single maintainer.", -6)
    if not info.get("license"):
        add("warn", "No licence declared.", -8)
    if version and info.get("latest") and version != info["latest"]:
        add("warn", f"Pinned {version}; latest is {info['latest']}.", -5)
    score = max(0, min(100, score))
    verdict = ("Looks reasonably safe to install" if score >= 80 else
               "Install with caution - review the warnings" if score >= 55 else
               "Risky - think twice before installing" if score >= 30 else
               "Do not install without deep review")
    return {"score": score, "verdict": verdict, "findings": findings}


def check(raw, ecosystem=None):
    parsed = parse_query(raw, ecosystem)
    if not parsed:
        raise ValueError("empty query")
    fetch = fetch_npm if parsed["ecosystem"] == "npm" else fetch_pypi
    info = fetch(parsed["name"])
    if info.get("not_found") and not ecosystem:
        other = "pypi" if parsed["ecosystem"] == "npm" else "npm"
        alt = (fetch_npm if other == "npm" else fetch_pypi)(parsed["name"])
        if not alt.get("not_found"):
            info, parsed["ecosystem"] = alt, other
    if info.get("not_found"):
        return {"found": False, **parsed}
    version = parsed["version"] or info["latest"]
    try:
        vulns = fetch_vulns(info["name"], version, info["ecosystem"])
    except Exception:
        vulns = []
    typo = typosquat_check(info["name"], info["ecosystem"])
    result = score_package(info, parsed["version"], vulns, typo)
    public = {k: v for k, v in info.items() if not k.startswith("_")}
    return {"found": True, "version_checked": version,
            "vulnerabilities": [v["id"] for v in vulns], **public, **result}


def main(argv=None):
    ap = argparse.ArgumentParser(description="Check a package before you install it.")
    ap.add_argument("query", nargs="+", help="package name or install command")
    ap.add_argument("--npm", action="store_true", help="force npm ecosystem")
    ap.add_argument("--pypi", action="store_true", help="force PyPI ecosystem")
    ap.add_argument("--json", action="store_true", help="machine-readable output")
    args = ap.parse_args(argv)
    ecosystem = "npm" if args.npm else "pypi" if args.pypi else None
    try:
        result = check(" ".join(args.query), ecosystem)
    except Exception as e:  # network / usage errors
        print(f"safeinstall: {e}", file=sys.stderr)
        return 2
    if args.json:
        print(json.dumps(result, indent=2))
    elif not result["found"]:
        print(f"NOT FOUND: '{result['name']}' does not exist on "
              f"{'npm' if result['ecosystem'] == 'npm' else 'PyPI'}. Check the spelling - "
              "nonexistent names are what typosquat attackers register.")
    else:
        icon = {"good": "✅", "warn": "⚠️", "bad": "🛑"}
        print(f"{result['name']}@{result['version_checked']} "
              f"({result['ecosystem']}) - safety {result['score']}/100")
        print(result["verdict"] + ".")
        for f in result["findings"]:
            print(f"  {icon[f['severity']]} {f['text']}")
    if not result["found"] or result.get("score", 0) < 55:
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
