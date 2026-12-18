# Changelog

All notable changes are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [0.3.0] - 2026-12-18

### Added
- Three workspaces from Home: Image, GIF and Video.
- Video editor: media bin, multi-track timeline (trim, split, ripple delete, snapping, zoom), keyframes, speed, transitions, animated titles, audio with waveforms and fades, a sounds library (Openverse audio), and MP4 export (H.264 + AAC through WebCodecs; WebM where WebCodecs is missing).
- GIF workspace and animated GIF export, encoded in Rust (per-frame palettes, size and frame-rate choices).
- Select objects by clicking them: an outline with scale and rotate handles, and a right-click menu (arrange, transform, blend, opacity, filters, copy and paste, export object, ask the assistant).
- Filter gallery (`Ctrl+Shift+F`) with 18 filters in Rust: motion blur, emboss, edges, posterize, threshold, pixelate, oil paint, halftone, glow, chromatic aberration, wave, ripple, twirl, pinch, noise, invert, solarize and sepia, with a live, drag-to-compare preview.
- Text tool: editable text layers with font, weight, italic, alignment, letter spacing, line height, outline and shadow. Text stays editable when moved or scaled.
- Picture library: search Openverse and Wikimedia Commons, then click or drag a picture onto the canvas; the layer keeps the creator and licence.
- Face sculpting rebuilt on a moving-least-squares warp: a 21-point front mesh with mirroring, a side-profile mode (midface, chin projection and height, jaw definition and angle, neck-jaw line, lips, nose, forehead) with presets such as Forward growth, Sculpt mode for dragging features directly, and hold-to-compare.
- Assistant providers: OpenRouter or any OpenAI-compatible endpoint (Ollama, LM Studio, OpenAI, Groq…), with presets.
- Motion: undo and redo rewind, deleted objects crumple away, new layers drop in, exports fly off, tool icons pop. All of it respects Reduce motion.

### Changed
- Every dropdown uses West Edit's own menu instead of the system picker; blend modes preview on hover.
- Website: the feature cards can be picked up and thrown again, each with its own effect, plus a live editor, workspace switcher and filter lens.

### Fixed
- Apple silicon builds are signed ad hoc, so macOS no longer reports the app as damaged.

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
