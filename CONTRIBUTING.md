# Contributing to SafeInstall

Thanks for helping people install more safely.

## Ground rules

- Zero keys, zero tracking: the web app and CLI must keep working with
  only public, unauthenticated registry APIs.
- Registry data is untrusted input: escape everything rendered, never
  `eval` fetched content.
- Scoring changes need a rationale and tests; false reassurance is the
  worst failure mode.
- Keep the CLI dependency-free (Python standard library only).

## Workflow

1. Open an issue first for scoring changes or new ecosystems.
2. Fork, branch, add tests (`python3 -m unittest discover -s tests`).
3. Verify the web app locally (`python3 -m http.server`) with a few
   known packages, including a typosquat and a vulnerable old version.
4. Open a pull request using the template.
