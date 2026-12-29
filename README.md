# 🛡️ SafeInstall — Check before you install

**Live app: https://amanvicky.github.io/safeinstall/**

Paste any `npm install …` / `pip install …` command (or just a package
name) and get an instant, live safety verdict — before the package runs
code on your machine.

## What it checks, live

- **Known vulnerabilities** for the exact version, from the
  [OSV.dev](https://osv.dev) database.
- **Typosquats** — names one or two edits away from very popular packages
  (`lodahs` vs `lodash`), the classic malware-registration trick.
- **Install scripts** — npm packages that execute code during
  `npm install` (`preinstall`/`install`/`postinstall`), the main
  supply-chain attack vector.
- **Maintenance health** — last publish date, package age, deprecation,
  yanked releases, maintainer count, weekly downloads.
- **Licence** — flagged when none is declared.

Everything runs in your browser against public registry APIs
(registry.npmjs.org, api.npmjs.org, pypi.org, api.osv.dev). No sign-up,
no API keys, no tracking; only the package name you check is sent to
those registries.

## CLI

Zero dependencies, Python 3.9+ standard library only:

```bash
python3 safeinstall.py requests
python3 safeinstall.py "pip install django==3.2"
python3 safeinstall.py --npm lodash
python3 safeinstall.py --json react@18.2.0   # machine-readable, CI-friendly
```

Exit code is `0` when the score is 55+, `1` when risky or not found, so
it drops into scripts and CI gates:

```bash
python3 safeinstall.py "$PKG" || echo "review before installing"
```

## The score

A transparent heuristic out of 100: vulnerabilities and typosquat
similarity cost the most, then install scripts, deprecation, staleness,
brand-new packages, near-zero downloads, single maintainers, and missing
licences. A high score means "no obvious red flags in live public data",
not "proven safe". Pin versions, use lockfiles, and review what you ship.

## Development

Static site (`index.html`, `style.css`, `app.js`) plus the CLI
(`safeinstall.py`) sharing the same scoring logic. Tests:

```bash
python3 -m unittest discover -s tests -v
node --check app.js
```

## Licence

MIT — see [LICENSE](LICENSE). Security reports: [SECURITY.md](SECURITY.md).
