const express = require("express");
const { execSync } = require("child_process");
const path = require("path");
const fs = require("fs");

const app = express();

// Load user config (config.json), fall back to config.example.json
function loadConfig() {
  const configPath = path.join(__dirname, "config.json");
  const examplePath = path.join(__dirname, "config.example.json");

  let raw;
  if (fs.existsSync(configPath)) {
    raw = JSON.parse(fs.readFileSync(configPath, "utf-8"));
  } else if (fs.existsSync(examplePath)) {
    console.warn(
      "⚠  No config.json found. Run `npm run setup` to configure.\n" +
        "   Falling back to config.example.json (no real results expected)."
    );
    raw = JSON.parse(fs.readFileSync(examplePath, "utf-8"));
  } else {
    throw new Error(
      "No config.json found. Run `npm run setup` to get started."
    );
  }

  // Expand ~ in scanRoots
  raw.scanRoots = (raw.scanRoots || []).map((p) =>
    p.replace(/^~/, process.env.HOME)
  );

  return raw;
}

const CONFIG = loadConfig();
const PORT = CONFIG.port || 3847;

app.use(express.static(path.join(__dirname, "public")));

function findGitRepos(roots) {
  const repos = [];
  for (const root of roots) {
    if (!fs.existsSync(root)) continue;
    try {
      const output = execSync(
        `find "${root}" -maxdepth 5 -name ".git" -type d 2>/dev/null`,
        { encoding: "utf-8", timeout: 10000 }
      );
      output
        .trim()
        .split("\n")
        .filter(Boolean)
        .forEach((gitDir) => {
          const repoPath = path.dirname(gitDir);
          if (
            !repoPath.includes("node_modules") &&
            !repoPath.includes(".cache")
          ) {
            repos.push(repoPath);
          }
        });
    } catch {
      // skip
    }
  }
  return repos;
}

function getRepoStats(repoPath, since, until) {
  const authorArgs = CONFIG.authors.map((a) => `--author="${a}"`).join(" ");
  const repoName = path.basename(repoPath);
  const parentName = path.basename(path.dirname(repoPath));
  const displayName = `${parentName}/${repoName}`;

  try {
    const logCmd = `git -C "${repoPath}" log ${authorArgs} --since="${since}" --until="${until}" --numstat --format="COMMIT|%H|%ae|%aI|%s" --no-merges 2>/dev/null`;
    const logOutput = execSync(logCmd, { encoding: "utf-8", timeout: 15000 });

    if (!logOutput.trim()) return null;

    const commits = [];
    let currentCommit = null;
    const fileChanges = [];

    for (const line of logOutput.split("\n")) {
      if (line.startsWith("COMMIT|")) {
        const parts = line.split("|");
        currentCommit = {
          hash: parts[1],
          email: parts[2],
          date: parts[3],
          message: parts.slice(4).join("|"),
        };
        commits.push(currentCommit);
      } else if (line.trim() && currentCommit) {
        const match = line.match(/^(\d+|-)\t(\d+|-)\t(.+)$/);
        if (match) {
          const added = match[1] === "-" ? 0 : parseInt(match[1], 10);
          const removed = match[2] === "-" ? 0 : parseInt(match[2], 10);
          fileChanges.push({
            added,
            removed,
            file: match[3],
            date: currentCommit.date,
            email: currentCommit.email,
          });
        }
      }
    }

    if (commits.length === 0) return null;

    const totalAdded = fileChanges.reduce((s, f) => s + f.added, 0);
    const totalRemoved = fileChanges.reduce((s, f) => s + f.removed, 0);
    const uniqueFiles = new Set(fileChanges.map((f) => f.file));

    // Language breakdown
    const langMap = {};
    for (const fc of fileChanges) {
      const ext = path.extname(fc.file).toLowerCase() || "(no ext)";
      if (!langMap[ext])
        langMap[ext] = { added: 0, removed: 0, files: new Set() };
      langMap[ext].added += fc.added;
      langMap[ext].removed += fc.removed;
      langMap[ext].files.add(fc.file);
    }

    const languages = Object.entries(langMap)
      .map(([ext, data]) => ({
        extension: ext,
        added: data.added,
        removed: data.removed,
        fileCount: data.files.size,
      }))
      .sort((a, b) => b.added + b.removed - (a.added + a.removed));

    // Daily timelines
    const dailyMap = {};
    const dailyLines = {};
    for (const c of commits) {
      const day = c.date.substring(0, 10);
      dailyMap[day] = (dailyMap[day] || 0) + 1;
    }
    for (const fc of fileChanges) {
      const day = fc.date.substring(0, 10);
      if (!dailyLines[day]) dailyLines[day] = { added: 0, removed: 0 };
      dailyLines[day].added += fc.added;
      dailyLines[day].removed += fc.removed;
    }

    return {
      repo: displayName,
      path: repoPath,
      commits: commits.length,
      linesAdded: totalAdded,
      linesRemoved: totalRemoved,
      filesChanged: uniqueFiles.size,
      languages,
      timeline: dailyMap,
      dailyLines,
      commitDetails: commits.map((c) => ({
        date: c.date,
        message: c.message,
        email: c.email,
        hash: c.hash.substring(0, 7),
        repo: displayName,
      })),
    };
  } catch {
    return null;
  }
}

app.get("/api/stats", (req, res) => {
  const { period = "1m" } = req.query;
  const now = new Date();
  const until = now.toISOString().split("T")[0];
  let since;

  const periodMap = {
    "1w": 7,
    "2w": 14,
    "1m": 30,
    "3m": 90,
    "6m": 180,
    "1y": 365,
  };
  const days = periodMap[period] || 30;
  since = new Date(now - days * 86400000).toISOString().split("T")[0];

  const repos = findGitRepos(CONFIG.scanRoots);
  const results = [];

  for (const repo of repos) {
    const stats = getRepoStats(repo, since, until);
    if (stats) results.push(stats);
  }

  results.sort(
    (a, b) => b.linesAdded + b.linesRemoved - (a.linesAdded + a.linesRemoved)
  );

  // Aggregates
  const globalLangMap = {};
  const globalTimeline = {};
  const globalDailyLines = {};
  let totalCommits = 0,
    totalAdded = 0,
    totalRemoved = 0,
    totalFiles = 0;

  // Per-account stats
  const accountStats = {};
  for (const author of CONFIG.authors) {
    accountStats[author] = { commits: 0, added: 0, removed: 0 };
  }

  // Hour × day-of-week coding patterns
  const codingPatterns = Array.from({ length: 7 }, () => new Array(24).fill(0));
  const allCommits = [];

  for (const r of results) {
    totalCommits += r.commits;
    totalAdded += r.linesAdded;
    totalRemoved += r.linesRemoved;
    totalFiles += r.filesChanged;

    for (const lang of r.languages) {
      if (!globalLangMap[lang.extension]) {
        globalLangMap[lang.extension] = { added: 0, removed: 0, fileCount: 0 };
      }
      globalLangMap[lang.extension].added += lang.added;
      globalLangMap[lang.extension].removed += lang.removed;
      globalLangMap[lang.extension].fileCount += lang.fileCount;
    }
    for (const [day, count] of Object.entries(r.timeline)) {
      globalTimeline[day] = (globalTimeline[day] || 0) + count;
    }
    for (const [day, lines] of Object.entries(r.dailyLines)) {
      if (!globalDailyLines[day]) globalDailyLines[day] = { added: 0, removed: 0 };
      globalDailyLines[day].added += lines.added;
      globalDailyLines[day].removed += lines.removed;
    }

    for (const c of r.commitDetails) {
      allCommits.push(c);
      const key = c.email.toLowerCase();
      for (const author of CONFIG.authors) {
        if (key === author.toLowerCase()) {
          accountStats[author].commits += 1;
        }
      }
      const d = new Date(c.date);
      codingPatterns[d.getDay()][d.getHours()] += 1;
    }
  }

  // Distribute lines proportionally per account
  for (const r of results) {
    const perEmail = {};
    for (const c of r.commitDetails) {
      const k = c.email.toLowerCase();
      perEmail[k] = (perEmail[k] || 0) + 1;
    }
    for (const author of CONFIG.authors) {
      const proportion = (perEmail[author.toLowerCase()] || 0) / (r.commits || 1);
      accountStats[author].added += Math.round(r.linesAdded * proportion);
      accountStats[author].removed += Math.round(r.linesRemoved * proportion);
    }
  }

  // Streak calculation
  const sortedDays = Object.keys(globalTimeline).sort();
  let longestStreak = 0,
    tempStreak = 0,
    currentStreak = 0;

  if (sortedDays.length > 0) {
    tempStreak = 1;
    for (let i = 1; i < sortedDays.length; i++) {
      const diff =
        (new Date(sortedDays[i]) - new Date(sortedDays[i - 1])) / 86400000;
      if (diff === 1) {
        tempStreak++;
      } else {
        longestStreak = Math.max(longestStreak, tempStreak);
        tempStreak = 1;
      }
    }
    longestStreak = Math.max(longestStreak, tempStreak);

    for (let i = 0; i <= 365; i++) {
      const key = new Date(new Date(until) - i * 86400000)
        .toISOString()
        .split("T")[0];
      if (globalTimeline[key]) {
        currentStreak++;
      } else if (i > 0) {
        break;
      }
    }
  }

  const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const dayTotals = codingPatterns.map((row) => row.reduce((s, v) => s + v, 0));
  const mostProductiveDay = dayNames[dayTotals.indexOf(Math.max(...dayTotals))] || "-";

  const globalLanguages = Object.entries(globalLangMap)
    .map(([ext, data]) => ({ extension: ext, ...data }))
    .sort((a, b) => b.added + b.removed - (a.added + a.removed));

  allCommits.sort((a, b) => new Date(b.date) - new Date(a.date));

  res.json({
    period,
    since,
    until,
    authors: CONFIG.authors,
    summary: {
      totalRepos: results.length,
      totalCommits,
      totalAdded,
      totalRemoved,
      totalFiles,
      netLines: totalAdded - totalRemoved,
    },
    streaks: {
      current: currentStreak,
      longest: longestStreak,
      mostProductiveDay,
      avgCommitsPerDay: sortedDays.length
        ? parseFloat((totalCommits / sortedDays.length).toFixed(1))
        : 0,
      activeDays: sortedDays.length,
    },
    accountStats,
    codingPatterns,
    timeline: globalTimeline,
    dailyLines: globalDailyLines,
    languages: globalLanguages,
    repos: results,
    recentCommits: allCommits.slice(0, 30),
  });
});

app.get("/api/config", (_req, res) => {
  // Only expose non-sensitive config fields to the frontend
  res.json({ authors: CONFIG.authors, port: PORT });
});

app.listen(PORT, () => {
  console.log(`\n  Git Stats Dashboard → http://localhost:${PORT}\n`);
});
