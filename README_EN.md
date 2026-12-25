<div align="center">
  <img src="./web/public/logo.svg" alt="JimiStudy Logo" width="84" height="84" />
  <h1>JimiStudy · 基米伴学</h1>
  <p><strong>Local-First AI Slide Study Workbench (PPTX / PDF)</strong><br />Anchor every slide to its own Q&amp;A note cards and region pins — bridging slides, AI conversations, and exam review in one workspace.</p>

  <p>
    <a href="./README.md">简体中文</a> · <strong>English</strong>
  </p>

  <p>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-4f46e5.svg" alt="MIT License" /></a>
    <img src="https://img.shields.io/badge/Node.js-%3E%3D20-339933.svg" alt="Node.js >= 20" />
    <img src="https://img.shields.io/badge/Storage-100%25%20Local--First-0ea5e9.svg" alt="Local-First" />
    <img src="https://img.shields.io/badge/AI%20Mode-Zero--API%20Web%20%2B%20OpenAI%20API-8b5cf6.svg" alt="Zero-API + OpenAI API" />
  </p>
</div>

---

## Why JimiStudy?

Studying technical lecture slides with AI usually feels fragmented:
- You read a slide, hit a confusing equation → open a screenshot tool → switch to a web AI chat → paste and ask → close the tab, and days later you **completely lose track of which slide each AI answer belonged to**;
- Copying math-heavy answers from Gemini / ChatGPT into a notes app often leaves **broken LaTeX, duplicated text fragments, and mangled Markdown tables**;
- Right before an exam, you just want to review all your questions and tricky points without flipping through hundreds of raw slides.

**JimiStudy** turns your slide deck into a structured, local-first study workbench:
- **Per-Slide Q&A Sub-Pages**: Every question, rendered math answer, region pin, and mastery tag stays permanently linked to its exact slide;
- **Zero-API Web AI Companion Mode**: Works seamlessly alongside your logged-in Gemini / ChatGPT / Kimi / DeepSeek browser sidebar or split-screen window (**\$0 API cost, 100% compliant**), plus optional direct OpenAI-compatible API integration;
- **100% Local & Private**: Every slide deck, note card, and cropped image is stored locally under `data/` with zero cloud upload.

---

## Core Features

### 1. Course → Multi-Chapter Slide Management & Smart Chapter Sorting

Real courses span dozens of chapter decks. JimiStudy organizes everything cleanly by **Course → Chapters**:

- **Batch Import (`.pptx` / `.ppt` / `.pdf`)**: Multi-select or drag-and-drop an entire course's chapter files at once;
- **High-Fidelity PPTX Conversion & Speaker Notes**: On Windows, silently invokes local Microsoft PowerPoint / WPS (or LibreOffice) in the background to produce crisp PDFs with 100% faithful layout and equations, while automatically extracting **PPT Speaker Notes** per slide;
- **Smart Bilingual Chapter Sorting**: Recognizes Chinese and English chapter numbering (`绪论`, `第一章`–`第九十九章`, `第1讲`, `Chapter 01`, `01_...`) for one-click sorting, plus drag-and-drop card reordering and quick `←` / `→` nudge buttons;
- **At-a-Glance Progress**: Each chapter card tracks annotated page counts, total Q&A turns, and flagged difficult pages.

![Course and Chapter Library](./docs/images/library.png)

---

### 2. Dual "Companion" × "Review" Layouts + Direct On-Slide Text & Image Annotations

Designed around the two real phases of studying — **asking AI alongside slides** and **full-screen distraction-free review** — plus direct on-slide markup:

#### Companion Mode (Built for Side-by-Side Web AI)
- **Full-Width Maximized Slide Canvas**: Zero wasted side columns — slides expand edge-to-edge with **mouse-wheel** and **arrow-key (`←` / `→` / `↑` / `↓`)** page flipping, plus `Ctrl + Wheel` zooming;
- **Unified Compact Bottom Bar**: Page navigation, zoom, annotation visibility toggle, and Speaker Notes on the left; **Text (`文字`)**, **Paste Image (`贴图`)**, **Crop (`框选`)**, **Copy Slide (`页图`)**, and **Notes (`笔记`)** grouped on the right — aligned right beside your browser AI sidebar's bottom input box without stealing horizontal slide space;
- **Direct On-Slide Text Boxes (`T`)**: Drag a rectangle directly on any slide — the **box width sets the wrap length** and the **box height sets the initial font size** (with a live `Aa` size preview), or single-click to start typing immediately. Includes a floating mini-toolbar for font size, bold, 5 ink colors, 4 background styles (transparent, frosted white, sticky yellow, soft indigo), drag-to-move, wrap-width drag handle, and corner scale handle;
- **Direct On-Slide Image Stickers (`Ctrl + V` / `贴图` / Drag & Drop)**: Copy any diagram or screenshot and press `Ctrl + V` right on the slide (or click `贴图` / drop a local image file) to place an aspect-ratio-locked, movable, resizable image overlay persisted locally per slide.

![Companion Mode with Full-Width Slide, On-Slide Annotation and Unified Bottom Bar](./docs/images/workspace-companion.png)

#### Review Mode (Full-Screen Review Without AI Sidebar)
- One-click switch in the top header to **Left Slide + Right Wide Q&A Cards**;
- Scrolling through slides syncs the right panel to that slide's **Q1 / Q2 structured Q&A cards**, styled with **editorial reading typography** (`65ch` optimal prose measure, generous `1.82` leading, clear heading proximity rhythm, book-style horizontal-rule tables, and restrained inline code styling);
- Equations or diagrams cropped during study remain marked with **numbered pins (`①`, `②`)** directly on the slide — click any pin or card badge to jump between them;
- Quick top-bar controls for **cross-chapter jumping**, mastery tagging (**Difficult / Review / Mastered**), and `Ctrl + K` in-deck search across slide text, on-slide text annotations, Q&A cards, and speaker notes.

![Review Mode: Slide + Editorial KaTeX Q&A Cards](./docs/images/workspace-review.png)

---

### 3. Zero-API Web AI Companion & Smart HTML/KaTeX Clipboard Parser

Use your existing logged-in web AI (Chrome's Ask Gemini sidebar, ChatGPT, Claude, DeepSeek, Kimi) with zero API keys or extra cost:

- **No External Screenshot Tool Needed**: Click **Copy Slide (`页图`)** or **Crop Region (`框选` / `S` / `Alt + Drag`)** to copy a crisp HiDPI PNG straight to your system clipboard, then press `Ctrl + V` in your AI sidebar;
- **Lossless LaTeX Formula Recovery**: Drag-select your question + AI response in the web AI tab and press `Ctrl + C`, then click **Paste Q&A Cards (`粘贴问答卡片`)** or press `Ctrl + V` in JimiStudy. Its built-in **HTML/KaTeX clipboard parser** reads `text/html` directly to recover original LaTeX from Gemini `data-math` attributes and KaTeX `<annotation>` nodes, removes duplicated visual DOM noise and `image_*.png` attachment chips, escapes `|` inside math within GFM tables (`\vert`), and **automatically splits multi-turn conversations into clean "Question Title → Rendered Answer" cards**;
- **Optional Direct API Mode**: Prefer chatting inside JimiStudy? Switch to **Direct API Mode** in Settings to connect any OpenAI-compatible Chat Completions endpoint (OpenAI, Gemini, DeepSeek, Qwen-VL, OpenRouter, local Ollama) with multi-profile switching, automatic vision-to-text fallback, SSE streaming, `±1` neighboring-slide context, and one-click AI note summarization.

---

### 4. Pure Notes Reader, Active-Recall Self-Test & Classified Export

When you want to review notes without flipping through slides, open **Pure Notes (`纯笔记`)**:

- **Flexible Grouping**: Read all notes grouped by **Course → Chapter** or by **Mastery Status** (`Difficult` / `Review` / `Mastered`), complete with a clickable Table of Contents and instant `View Original Slide` deep links;
- **Active-Recall Self-Test Mode (`自测：只看问题`)**: Collapses every answer into a clean list of the questions you asked while studying — test your recall first, then click any card to reveal its full answer;
- **One-Click Classified Export**: Export a structured Markdown handbook (`.md`) with auto-generated TOC, or use the print-optimized **Print / Save as PDF** view for tablet or paper review.

![Pure Notes Hub and Self-Test Export](./docs/images/notes-hub.png)

---

## Quick Start

### Prerequisites
- [Node.js](https://nodejs.org/) `>= 20` (22 / 24 LTS recommended)
- Optional for `.pptx` / `.ppt` import: local Microsoft PowerPoint, WPS Office, or LibreOffice (`.pdf` decks require zero external tools)

### Windows One-Click Silent Launch (No Terminal Window)

1. Clone this repository:
   ```bash
   git clone https://github.com/Huangkkkw/JimiStudy.git
   cd JimiStudy
   ```
2. Double-click **`启动StudyHelper.vbs`** (or `启动StudyHelper.bat`) in the project root:
   - Automatically installs dependencies and builds on first launch;
   - Starts the local Node.js backend **silently in the background (no CMD black window)** and opens `http://127.0.0.1:3456` in Google Chrome;
   - Tip: Create a Desktop shortcut to `scripts/start-silent.vbs` with your favorite `.ico` for instant one-click launching.
3. To stop the background server cleanly, click the **Power button** in the top-right corner of the web UI, or double-click **`停止StudyHelper.bat`**.

### macOS / Linux / CLI Launch

```bash
git clone https://github.com/Huangkkkw/JimiStudy.git
cd JimiStudy
npm install
npm run build
npm run start
# Open http://127.0.0.1:3456 in your browser
```

### Development Mode

```bash
npm run dev
# Frontend (Vite): http://127.0.0.1:5173
# Backend (Express): http://127.0.0.1:3456
```

---

## Recommended Workflows

### Workflow A: Zero-API Web AI Companion (3 Steps)
1. **Side-by-Side Setup**: Open `http://127.0.0.1:3456` in Google Chrome and open Chrome's **Ask Gemini** side panel (or tile ChatGPT / Claude / DeepSeek on the right half of your screen).
2. **Instant Slide/Region Copy**: Stay in **Companion (`伴学`)** mode, scroll slides with your mouse wheel, click **Crop (`框选`)** or **Slide (`页图`)** on the right border, and press `Ctrl + V` in the AI chat box.
3. **One-Click Q&A Card Capture**: Select your question + AI answer and press `Ctrl + C`, click **Notes (`笔记`) → Paste Q&A Cards** (or `Ctrl + V`), and JimiStudy restores every LaTeX formula, splits multi-turn Q&As into individual cards, and drops a numbered pin `①` if you cropped a region.

### Workflow B: Exam Review & Self-Testing
1. Close the AI sidebar and toggle to **Review (`复习`)** mode for full-screen side-by-side slides + Q&A cards;
2. Open **Pure Notes (`纯笔记`)**, filter by **Difficult (`重点难点`)**, and enable **Questions Only (`自测：只看问题`)** to quiz yourself;
3. Click **Export Classified Notes (`.md`)** or **Print / Save as PDF** whenever you want offline handouts.

### Workflow C: Direct OpenAI-Compatible API Mode (Optional)
1. Open **Settings** from the top bar and switch to **Direct API Mode**;
2. Pick a provider preset (OpenAI, Gemini, DeepSeek, Qwen-VL, OpenRouter, Ollama) or configure any OpenAI-compatible Base URL & API key, then test and save;
3. Chat directly inside the workspace with vision support, streaming replies, neighboring slide context, and one-click summarization into slide notes.

---

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Mouse Wheel` or `←` / `→` / `↑` / `↓` | Previous / next slide |
| `Ctrl + Mouse Wheel` | Zoom slide canvas in / out |
| `T` | Draw an on-slide text box (height = font size, width = wrap width) |
| `Ctrl + V` (outside text inputs) | Paste a clipboard image directly onto the current slide |
| `S` or `Alt + Drag` | Crop slide region (copy PNG + create linked pin) |
| `N` | Toggle current slide's Q&A notes drawer |
| `Ctrl + K` | Search across the entire deck (slide text, on-slide notes, Q&A cards, speaker notes) |
| `Delete` / `Backspace` | Delete selected on-slide text box or image overlay |
| `Esc` | Cancel tool mode or close modal |

---

## Tech Stack & Project Structure

- **Frontend**: React 19 + TypeScript 5.8 + Vite 6 + Tailwind CSS v4 + `pdfjs-dist` (bundled local CMap & standard fonts) + `react-markdown` / `remark-gfm` / `remark-math` / `rehype-katex`
- **Backend**: Node.js + Express 5 + TypeScript + `adm-zip` / `fast-xml-parser`
- **Local-First Security**: All study data is stored as human-readable JSON + PDF + images inside `data/` (gitignored for privacy and easy backup). The server binds strictly to `127.0.0.1` with localhost-only CORS restrictions.

```text
JimiStudy/
├── server/src/          # Local Express API, PPTX-to-PDF converter, streaming LLM proxy & atomic storage
├── shared/              # Shared TypeScript types & smart Chinese/English chapter sorting
├── web/
│   ├── public/logo.svg  # Default vector icon (drop web/public/icon.png locally to customize)
│   └── src/
│       ├── components/  # Library, Study Workspace, Slide Canvas, Q&A Cards, Pure Notes Hub, Settings
│       └── lib/         # HTML/KaTeX clipboard parser, HiDPI PDF renderer & cropper, API client
├── scripts/             # Windows silent no-console launcher / stopper scripts
├── docs/images/         # Showcase screenshots generated exclusively from synthetic demo decks
└── data/                # Local user study data created at runtime (excluded from Git)
```

> **Custom Local Icon Tip**: Place any transparent PNG at `web/public/icon.png` (already ignored by `.gitignore`) and run `npm run build` to use your own custom app icon locally while falling back cleanly to `logo.svg` for fresh clones.

---

## License

Released under the [MIT License](./LICENSE). Issues, stars, and pull requests are welcome!
