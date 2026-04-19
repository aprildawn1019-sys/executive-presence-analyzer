# Executive Presence Analyzer

A locally-run tool that analyzes recordings of you speaking and identifies specific communication patterns — filler words, hedging language, pacing, pauses, body language — then tells you what research associates each pattern with and gives you specific, timestamped recommendations.

It does not score you. It identifies observable behaviors, cites the research, and shows you exactly what to change and what to keep doing.

> **Designed for personal communication development.** Using this tool to evaluate other people — especially in hiring, promotion, or employment contexts — is a **prohibited use**. See [DISCLAIMER.md](./DISCLAIMER.md).

---

## What You Get

- A three-tab HTML report: **Your Numbers** (metrics), **What to Change** (priority patterns), **What to Keep** (replication moments)
- Timestamped evidence clips for each finding
- Before/after transcript corrections with fillers and hedges removed
- A cleaned audio track of your own voice with disfluencies cut out
- Research citations for every pattern identified (Hewlett 2023, Burgoon et al. 2021, NCVS 2022, and others)

See [GUIDE.md](./GUIDE.md) for how to read your report.

---

## Requirements

- **macOS** (Apple Silicon or Intel)
- **Node.js 18+**
- **Python 3.10+**
- **ffmpeg**
- **yt-dlp** (optional — only needed to download YouTube videos directly)
- **Anthropic API key** (required) — [get one here](https://console.anthropic.com/)
- **Hugging Face token** (optional — only needed for multi-speaker videos) — [get one here](https://huggingface.co/settings/tokens)

All analysis runs locally on your machine. The only external API call is to Anthropic for the vision and language analysis. You pay Anthropic for your own usage; everything else is free.

---

## Install

### One-click install (recommended)

```bash
git clone https://github.com/aprildawn1019-sys/executive-presence-analyzer.git
cd executive-presence-analyzer
./install.sh
```

The installer walks you through everything: Homebrew, ffmpeg, cmake, Node, Python, the Python environment, and Node packages. It also prompts for your API keys and writes them to `.env`.

Takes 5–10 minutes depending on internet speed.

### Manual install

```bash
git clone https://github.com/aprildawn1019-sys/executive-presence-analyzer.git
cd executive-presence-analyzer

# System dependencies
brew install ffmpeg cmake node python@3.11 yt-dlp

# Python environment
python3.11 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# Node dependencies
npm install

# Configure API keys
cp .env.example .env
# Edit .env and add your ANTHROPIC_API_KEY (and HUGGINGFACE_TOKEN if you have multi-speaker videos)
```

---

## Usage

### From Claude Code (easiest)

Open the project folder in [Claude Code](https://claude.ai/code). The tool's agent flow will greet you and guide you through:

1. Pick a video (it can scan your Downloads/Desktop, accept a drag-drop, or download a YouTube URL)
2. Describe the context (interview, talk, standup, etc.)
3. It runs analysis and opens the HTML report in your browser

Say `analyze` to start, `guide` for the report walkthrough, or `check setup` to verify installation.

### From the command line

```bash
node analyze.js --video /path/to/your-recording.mp4 --context "quarterly review"
```

Output goes to `reports/ep-report-<session-id>.html`.

---

## How It Works

1. **Transcription** — Whisper extracts word-level timestamps locally
2. **Speaker diarization** (multi-speaker only) — pyannote identifies who speaks when
3. **Signal analysis** — the transcript is scored for disfluency density, authority markers, and structural strength; high-signal windows are selected for deep analysis
4. **Frame extraction** — ffmpeg pulls still frames at filler-word timestamps and across selected windows
5. **Vision + language analysis** — Claude analyzes frames and transcript segments through the research frameworks
6. **Report generation** — findings are assembled into an HTML report with embedded clips, cleaned audio, and recommendations

The full methodology, prompts, and orchestration logic are visible in this repo: `CLAUDE.md`, `CONTEXT.md`, `SKILL-*.md`, and `prompts/`. Transparency is intentional — this is a research-backed tool, not a black box.

---

## Important Caveats

- **Most numeric benchmarks in reports are coaching proxies**, not empirically validated cutoffs. The only fully research-derived quantitative benchmark is the NCVS speaking pace range (140–160 WPM). All benchmarks are labeled with their source status.
- **This tool does not measure "executive presence"** as a construct. It identifies observable behaviors that research associates with professional credibility. Assessment of EP requires human calibration against exemplars, which is not currently included.
- **Do not use this tool for hiring, promotion, or other employment decisions.** See [DISCLAIMER.md](./DISCLAIMER.md).

---

## Documentation

- **[GUIDE.md](./GUIDE.md)** — How to read your report
- **[DISCLAIMER.md](./DISCLAIMER.md)** — Limitations, prohibited uses, applicable law
- **[CONTEXT.md](./CONTEXT.md)** — Design rationale and origin
- **[ROADMAP.md](./ROADMAP.md)** — Planned improvements
- **[NOTICE.md](./NOTICE.md)** — License and commercial-use terms
- **[CLAUDE.md](./CLAUDE.md)** — Agent orchestration (used by Claude Code)
- **[SKILL-*.md](./)** — Subsystem specifications (analysis, speech, media, report, exemplars, Claude API)
- **[prompts/](./prompts/)** — System prompts

---

## License

Source-available under the **PolyForm Noncommercial License 1.0.0**. Free for personal, research, and educational use.

**Commercial use requires a separate license.** See [NOTICE.md](./NOTICE.md) for details and contact.

---

## Author

April Dawn — [april.dawn1019@gmail.com](mailto:april.dawn1019@gmail.com)
