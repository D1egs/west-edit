# Security policy

## Reporting a vulnerability

Please do **not** open a public issue. Report it privately through
[GitHub security advisories](https://github.com/D1egs/west-edit/security/advisories/new).

Include what you found, how to reproduce it, and the version affected. You should get a reply within a week.

## Supported versions

Security fixes go into the latest release.

## What West Edit does to stay safe

- The Content Security Policy blocks all remote scripts and styles. HTTPS connections are used only by the optional assistant (OpenRouter) and image search (Openverse).
- Your OpenRouter key is stored in the app's local storage on your computer and is sent only to openrouter.ai.
- SVG drawn by the assistant must be self-contained: scripts, foreignObject and external links are refused.
- File writes are limited to Desktop, Pictures, Documents and Downloads, plus paths you pick in a save dialog.
- Projects are stored locally; nothing is uploaded.
- The Rust image engine has no third-party dependencies.
