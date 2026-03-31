# 📊 Git Stats Dashboard

A beautiful, self-hosted dashboard that visualises your git activity across all local repositories — commits, lines of code, streaks, coding patterns, and more.

![dashboard preview](https://placehold.co/1200x600/0d1117/58a6ff?text=Git+Stats+Dashboard)

## Features

- **Contribution heatmap** — GitHub-style calendar grid
- **Commit activity** — daily bar chart
- **Lines over time** — added vs removed area chart
- **Coding patterns** — hour × day-of-week heatmap (when do you code most?)
- **Language breakdown** — donut chart + table by file extension
- **Per-account split** — if you commit from multiple git identities
- **Repo breakdown** — sorted by activity, with visual bars
- **Streak tracking** — current streak, longest streak, avg commits/day
- **Recent commits feed** — last 30 commits with repo tags
- **Time filters** — 1W · 2W · 1M · 3M · 6M · 1Y

## Setup

### 1. Clone & install

```bash
git clone https://github.com/YOUR_USERNAME/git-stats-dashboard.git
cd git-stats-dashboard
npm install
```

### 2. Configure

Run the interactive setup wizard — it will scan your repos, suggest your commit emails, and write a `config.json`:

```bash
npm run setup
```

Or copy the example manually:

```bash
cp config.example.json config.json
```

Then edit `config.json`:

```json
{
  "authors": [
    "you@work.com",
    "you@personal.com"
  ],
  "scanRoots": [
    "~/Desktop/projects",
    "~/code"
  ],
  "port": 3847
}
```

| Field        | Description                                                      |
|--------------|------------------------------------------------------------------|
| `authors`    | Git commit email addresses to track (supports multiple accounts) |
| `scanRoots`  | Directories to recursively search for git repos (supports `~`)  |
| `port`       | Local server port (default: `3847`)                              |

> ⚠ `config.json` is gitignored — your personal settings are never committed.

### 3. Run

```bash
npm start
```

Open **http://localhost:3847** in your browser.

## How it works

The Node.js server runs `git log` with your author emails and `--numstat` across every repo found under your scan roots. Results are aggregated in memory and served as JSON to the frontend. No data leaves your machine.

Scanning ~30 repos typically takes 5–15 seconds depending on repo sizes and the time range selected.

## Requirements

- Node.js 16+
- Git

## License

MIT
