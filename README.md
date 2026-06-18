# Folha

A minimal desktop Markdown editor for macOS, built with Tauri, SvelteKit, and Tiptap.

![License](https://img.shields.io/badge/license-MIT-blue.svg)
![Version](https://img.shields.io/badge/version-0.1.0-gray.svg)

## Features

- **Rich Markdown editing** via Tiptap — with tables, task lists, images, and links
- **Raw mode** — toggle between rich editor and plain Markdown textarea
- **HTML file support** — open and edit `.html` files with a live preview
- **Folder-based workflow** — open a folder and navigate files from the sidebar
- **Find & Replace** — with forward/backward search across all editor modes
- **Zoom control** — `⌘+` / `⌘-` / `⌘0` to adjust text size
- **File watching** — sidebar updates automatically when files change on disk
- **Native macOS feel** — overlay title bar, traffic light controls, drag to move window

## Tech Stack

- [Tauri 2](https://tauri.app) — native desktop shell (Rust)
- [SvelteKit 2](https://kit.svelte.dev) + [Svelte 5](https://svelte.dev) — frontend framework
- [Tiptap 3](https://tiptap.dev) — rich text / Markdown editor engine
- [Vite](https://vitejs.dev) — build tool
- [Lucide Svelte](https://lucide.dev) — icons

## Getting Started

### Prerequisites

- [Node.js](https://nodejs.org) ≥ 18
- [Rust](https://www.rust-lang.org/tools/install)
- [Tauri CLI prerequisites](https://tauri.app/start/prerequisites/)

### Install

```bash
git clone https://github.com/hugons/folha.git
cd folha
npm install
```

### Run in development

```bash
npm run tauri dev
```

### Build

```bash
npm run tauri build
```

## Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `⌘\` | Toggle sidebar |
| `⌘F` | Find |
| `⌘+` / `⌘=` | Zoom in |
| `⌘-` | Zoom out |
| `⌘0` | Reset zoom |

## License

[MIT](LICENSE)
