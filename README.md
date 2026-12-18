<div align="center">

<img src="docs/logo.png" width="96" height="96" alt="West Edit logo">

# West Edit

**A fast, lightweight photo editor with a Rust core.**

A 1.6 MB installer. Opens in under half a second. No account, no cloud, no telemetry.

[![CI](https://github.com/D1egs/west-edit/actions/workflows/ci.yml/badge.svg)](https://github.com/D1egs/west-edit/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/D1egs/west-edit?include_prereleases&label=release&color=000)](https://github.com/D1egs/west-edit/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-000)](LICENSE)

[Download](https://github.com/D1egs/west-edit/releases) · [Features](#features) · [Build from source](#build-from-source) · [Architecture](#architecture)

<img src="docs/screenshot.jpg" alt="West Edit editing a landscape photo, with the tools list, brush presets and layers panel open" width="100%">

</div>

## Why West Edit

Most photo editors are either heavy suites or thin web toys. West Edit sits in between: real tools that change real pixels, in an app small enough to download in a second.

| | West Edit 0.1 on Windows 11 |
|---|---|
| Installer | **1.6 MB** (NSIS) |
| Installed app | **4.9 MB** |
| Time to window | **~0.3 s** |
| App process memory | **~5 MB** (the WebView2 interface adds ~200 MB, shared with the system) |
| Image engine | Rust, also compiled to an 86 KB WebAssembly module |

<sub>Measured on one machine with an empty workspace. Your numbers will vary; open an issue if they look very different.</sub>

## Features

**Retouching**
- Liquify with push, pull, expand, pinch, twirl, restore and smooth. The warp is a displacement field over the original pixels, so restoring is lossless.
- Face Reshape with 12 controls: eye size, distance and height; nose width and length; mouth width, smile and lips; face width, jaw, chin and forehead. You place five guide points; nothing is guessed.
- Healing brush, clone stamp (aligned or not), smudge, blur, sharpen, dodge, burn, sponge.

**Painting**
- Brush and eraser with size, hardness, opacity, **flow** and **spacing**.
- Built-in presets (hard, soft, airbrush, pencil, ink, marker, glaze, stipple) plus your own saved presets.

**Selections**
- Rectangular and elliptical marquee, lasso, polygonal lasso, magnetic lasso, magic wand, quick selection, selection brush.
- Add, subtract and intersect; feather, expand, contract, smooth, invert, colour range, select similar.
- Every paint, retouch and adjustment respects the selection.

**Adjustments**
- Exposure, brightness, contrast, levels, curves, temperature, tint, saturation, vibrance, hue.
- Skin smoothing, blur, sharpen, vignette, grain, gradient map. Live preview, applied at full resolution.

**Workspace**
- Projects with thumbnails, folders, search and sort. Several documents in tabs.
- Autosave to local storage and crash recovery ("continue where you left off").
- Layers with blend modes, opacity, reorder, merge and duplicate. Undo history with an adjustable depth and a memory cap.
- Rulers, guides, grid and snapping. Crop, resize, rotate, flip, layer transform.
- Export PNG, JPG and WebP with quality and scale. Save `.wedit` project files.

**Make it yours**
- Themes (Black, Graphite, Midnight), six accent colours, interface scale, canvas backdrop, reduce motion.
- Undo depth, autosave delay, and default rulers, grid and snapping in **Settings** (`Ctrl+,`).
- The tools bar collapses to icons or expands to show every tool by name.

## Download

Get the latest installer from **[Releases](https://github.com/D1egs/west-edit/releases)**. Windows 10 and 11 (x64). WebView2 is already part of Windows 11; the installer fetches it on Windows 10 if needed.

The installer is not code-signed yet, so Windows SmartScreen may warn the first time. Choose **More info → Run anyway**, or build it yourself from source.

## Keyboard shortcuts

| Tool | Key | | Action | Keys |
|---|---|---|---|---|
| Move | `V` | | Undo / redo | `Ctrl+Z` / `Ctrl+Shift+Z` |
| Marquee | `M` | | New project | `Ctrl+N` |
| Lasso tools | `L` | | Open / save | `Ctrl+O` / `Ctrl+S` |
| Wand, quick selection, selection brush | `W` | | Export | `Ctrl+Alt+E` |
| Crop | `C` | | Select all / deselect | `Ctrl+A` / `Ctrl+D` |
| Healing brush | `J` | | Invert selection | `Ctrl+Shift+I` |
| Clone stamp | `S` | | New layer | `Ctrl+Shift+N` |
| Brush / eraser | `B` / `E` | | Merge down | `Ctrl+E` |
| Liquify / Face Reshape | `Y` | | Fit on screen / 100% | `Ctrl+0` / `Ctrl+1` |
| Blur, sharpen, smudge | `R` | | Brush size | `[` / `]` |
| Dodge, burn, sponge | `O` | | Compare with original | hold `\` |
| Adjustments / transform | `A` / `T` | | Pan | hold `Space` |
| Hand / zoom | `H` / `Z` | | Settings | `Ctrl+,` |

`Shift` + a tool key cycles through its group. The full list is in **Help → Keyboard shortcuts** (`Ctrl+/`).

## Build from source

You need [Node.js](https://nodejs.org) 20+, [Rust](https://rustup.rs) stable and, on Windows, the MSVC build tools.

```sh
git clone https://github.com/D1egs/west-edit.git
cd west-edit
npm install

npm run tauri dev       # desktop app with hot reload
npm run tauri build     # installers in src-tauri/target/release/bundle
```

The image engine ships prebuilt as `src/engine/west_edit_engine.wasm`. After changing anything in `engine/`, rebuild it:

```sh
rustup target add wasm32-unknown-unknown
npm run build:engine
npm run test:engine
```

## Architecture

```
engine/        Rust image engine (no dependencies): filters, curves, liquify,
               face warp, selections. Builds as a native crate and as WebAssembly.
src/           Interface: React + TypeScript + Tailwind, state in Zustand.
  engine/      Document model, history, tools, renderer, and the bridge to Rust.
  components/  Panels, dialogs and the canvas.
src-tauri/     Tauri 2 desktop shell: window, file dialogs, scoped file access.
```

Pixel work that touches the whole image runs in Rust. The canvas renderer and brush compositing use the browser's 2D canvas, which is GPU-accelerated in WebView2.

## Privacy and security

- West Edit makes **no network requests**. Projects live on your computer.
- The desktop app can write files only to Desktop, Pictures, Documents and Downloads, plus wherever you choose in a save dialog.
- Found a vulnerability? Please report it privately; see [SECURITY.md](SECURITY.md).

## Roadmap

Honest list of what is not built yet:
- Layer masks, groups, clipping and layer effects
- Adjustment layers, HSL per colour, colour balance, LUTs
- Spot healing and patch tool; mesh, perspective and puppet warp
- Automatic face and subject detection (needs a bundled on-device model)
- Pen pressure, brush stabilisation, custom brush tips
- Customisable keyboard shortcuts
- PSD import, macOS and Linux builds

## Contributing

Bug reports, ideas and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first; it is short.

## License

[MIT](LICENSE)
