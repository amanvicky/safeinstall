# SafeInstall

Paste an install command, get a safety check before the package runs
anything on your machine.

**Try it: https://amanvicky.github.io/safeinstall/** (no sign-up)

![SafeInstall](docs/screenshot-home.png)

I kept seeing typosquat packages in the news (`lodahs`, `reqeusts`,
that kind of thing) and wanted a quick way to sanity-check a name
before installing it. `npm audit` only helps after the install, which
is a bit late if the package has a postinstall script.

So this checks, live, for npm and PyPI packages:

- known vulnerabilities for that exact version (from OSV.dev)
- names that look like typosquats of popular packages
- install scripts (`preinstall` / `install` / `postinstall`)
- how stale it is, downloads, maintainer count, deprecation
- whether a licence is declared at all

and boils it down to a score out of 100 with the reasons listed.
`lodahs` scores 51, for example:

![lodahs result](docs/screenshot-result.png)

Everything runs in the browser against the public npm/PyPI/OSV APIs.
No account, no API key, nothing tracked. Only the package name you
type gets sent to those registries.

## CLI

There's also a small Python CLI (stdlib only, nothing to install):

```bash
python3 safeinstall.py requests
python3 safeinstall.py "pip install django==3.2"
python3 safeinstall.py --npm lodash
python3 safeinstall.py --json react@18.2.0
```

Exit code is 0 if the score is 55+, 1 if it's risky or the package
doesn't exist. Handy as a CI gate before adding a dependency.

![CLI](docs/screenshot-cli.png)

## How the score works

Starts at 100. Vulnerabilities and typosquat similarity cost the most,
then install scripts, deprecation, staleness, brand-new packages,
near-zero downloads, single maintainer, missing licence. It's a
heuristic, not a guarantee: a high score means "nothing obviously
wrong in the public data", not "proven safe". Pin your versions.

## Running locally

```bash
python3 -m http.server   # then open http://localhost:8000
python3 -m unittest discover -s tests -v
```

## Ideas / TODO

- crates.io and RubyGems support
- paste a whole `package.json` or `requirements.txt`
- flag sudden maintainer changes

Bug reports welcome, especially wrong verdicts. MIT licensed.
