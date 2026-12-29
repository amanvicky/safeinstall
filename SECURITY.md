# Security Policy

SafeInstall is a safety tool, so reports about ways it could give a
false sense of security are especially valuable.

## Reporting a vulnerability

Report privately using GitHub's private vulnerability reporting for
this repository (Security tab -> Report a vulnerability). Do not open a
public issue for a suspected vulnerability. Never include API keys or
credentials — SafeInstall needs none.

Especially in scope:

- A package that scores high despite a known vulnerability, typosquat
  risk, or install script that SafeInstall failed to surface.
- XSS or injection through package names, descriptions, or other
  registry data rendered in the web app.
- CLI argument or output handling that could execute untrusted input.

## Supported versions

Fixes are applied to the latest code on the default branch and the live
site.

## Honest limits

SafeInstall queries public data (OSV.dev, npm, PyPI) at check time. It
cannot detect unpublished malware, compromised maintainer accounts that
have not yet been reported, or vulnerabilities with no advisory. A high
score is not a guarantee of safety.
