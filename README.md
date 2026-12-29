# 🛡️ SafeInstall — Check before you install

[![Live app](https://img.shields.io/badge/live%20app-amanvicky.github.io%2Fsafeinstall-4ade80)](https://amanvicky.github.io/safeinstall/)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-blue.svg)](LICENSE)
[![No API keys](https://img.shields.io/badge/API%20keys-none%20needed-brightgreen.svg)](#what-it-checks-live)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-orange.svg)](CONTRIBUTING.md)

**▶ Try it now: https://amanvicky.github.io/safeinstall/** — no sign-up, works in 5 seconds.

![SafeInstall home](docs/screenshot-home.png)

> `npm install lodahs` — one transposed pair of letters. SafeInstall scores it **51/100, risky**, before it ever runs on your machine:

![SafeInstall result for lodahs](docs/screenshot-result.png)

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

## Why this exists

Supply-chain attacks rarely break in — they get *installed*. A typosquat
name, a compromised maintainer account, a helpful-looking package with a
`postinstall` script: by the time a scanner runs in CI, the code already
executed on a developer laptop. SafeInstall is the 5-second check
*before* the install command, using live public data, free for everyone.

|  | SafeInstall | `npm audit` / `pip-audit` | Registry pages |
|---|---|---|---|
| Works **before** installing | ✅ | ❌ after install | ⚠️ manual |
| Typosquat detection | ✅ | ❌ | ❌ |
| Install-script warning | ✅ | ❌ | ❌ |
| Maintenance + licence signals | ✅ | ❌ | ⚠️ scattered |
| No account / API key | ✅ | ✅ | ✅ |
| Shareable check link | ✅ | ❌ | ❌ |

## CLI

Zero dependencies, Python 3.9+ standard library only:

```bash
python3 safeinstall.py requests
python3 safeinstall.py "pip install django==3.2"
python3 safeinstall.py --npm lodash
python3 safeinstall.py --json react@18.2.0   # machine-readable, CI-friendly
```

![SafeInstall CLI](docs/screenshot-cli.png)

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

## Roadmap

- [ ] crates.io, RubyGems and Go module checks
- [ ] Batch mode: paste a `package.json` / `requirements.txt`
- [ ] GitHub Action wrapper for PR install-command checks
- [ ] Maintainer-change and publish-burst anomaly signals

## FAQ

**Is a high score a guarantee?** No. It means no obvious red flags in
live public data (OSV.dev, npm, PyPI) at check time. Unpublished malware
and unreported compromises cannot be detected by anyone from public data.

**What data leaves my browser?** Only the package name being checked,
sent to the public registries above. No accounts, no tracking, no keys.

**Can I use it in CI?** Yes — the CLI's exit code and `--json` output are
designed for it.

---

⭐ **If SafeInstall saved you from a sketchy install, a star helps other
developers find it before they need it.** Issues and PRs welcome —
especially wrong-verdict reports.

## Licence

MIT — see [LICENSE](LICENSE). Security reports: [SECURITY.md](SECURITY.md).
