# Maintaining SafeInstall

SafeInstall checks npm and PyPI packages live — vulnerabilities,
typosquats, install scripts, maintenance health, licence — in the
browser and via a zero-dependency CLI.

## Maintainer

- Primary maintainer: [@amanvicky](https://github.com/amanvicky)
- Security reports: private vulnerability reporting only — see
  [SECURITY.md](SECURITY.md).

## Triage

Wrong-verdict reports are the highest priority: a false "safe" is worse
than a false alarm. Triage is otherwise best-effort.

## Dependencies

The project intentionally has almost none: static site, standard-library
CLI. Dependabot watches GitHub Actions weekly.

## Priorities

1. No false reassurance: scoring accuracy and honest limits.
2. More ecosystems (crates.io, RubyGems, Go) with the same live model.
3. Batch checks for lockfiles and requirements files.
4. Keeping it free, keyless, and instant.
