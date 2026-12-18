# Changelog

All notable changes are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [0.2.0] - 2026-12-18

### Added
- Assistant panel (`Ctrl+K`) using your own OpenRouter key: chat, image search (Openverse, editable licences), SVG drawing, text, adjustments, layer edits, image generation and optional web search. Auto picks the best model with vision and tool use.
- macOS (Apple silicon and Intel) and Linux (deb, rpm, AppImage) builds.
- Pen pressure for brush, eraser and clone stamp (size, opacity or both).
- Rebindable keyboard shortcuts; macOS shows ⌘ ⌥ ⇧.
- Launch screen with real progress, drop-zone frame, images that glide into place when dropped, and softer panel, card and button motion. All of it respects Reduce motion.

## [0.1.0] - 2026-12-18

First public release.

### Added
- Rust image engine (native and WebAssembly): adjustments, curves, levels, gradient map, skin smoothing, liquify, face reshape, selections.
- Workspace with projects, folders, search, tabs, autosave and recovery.
- Retouching: liquify, Face Reshape (12 controls), healing, clone, smudge, blur, sharpen, dodge, burn, sponge.
- Brush and eraser with flow, spacing and presets, including saved presets.
- Selection tools: marquees, lassos (freehand, polygonal, magnetic), magic wand, quick selection, selection brush, refine.
- Layers with blend modes; rulers, guides, grid and snapping; crop, resize, rotate, flip.
- Export to PNG, JPG and WebP; `.wedit` project files (earlier `.ilab` files still open).
- Settings: themes, accent colours, interface scale, canvas backdrop, reduce motion, undo depth, autosave delay.
- Windows installer (NSIS and MSI).
