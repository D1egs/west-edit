# Contributing to West Edit

Thanks for helping. A few rules keep the app small and honest.

## Principles

1. **Every control does something real.** No buttons that look finished but do nothing, and no faked results (for example, pretending to detect a face).
2. **Pixel work belongs in Rust.** If a change loops over image pixels, put it in `engine/` with a test, and call it through `src/engine/rust.ts`.
3. **Stay light.** Prefer no new dependency over a small one. Explain any new dependency in the pull request.
4. **Keep the interface quiet.** Black surfaces, one accent colour, short labels.

## Setup

```sh
npm install
npm run tauri dev
```

Engine changes:

```sh
rustup target add wasm32-unknown-unknown
npm run build:engine   # rebuilds src/engine/west_edit_engine.wasm
npm run test:engine
```

## Before you open a pull request

- `npm run build` passes (type-check and production build)
- `cargo fmt`, `cargo clippy -- -D warnings` and `cargo test` pass in `engine/`
- You tried the change in the app, and the pull request says how
- One topic per pull request; describe what changed for the user

## Reporting bugs

Use the bug report form. Include your West Edit version (Help → About) and the steps that cause it.
