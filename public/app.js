let timelineChart = null;
let langChart = null;
let linesChart = null;
let accountChart = null;
let repoPieChart = null;
let currentPeriod = "1m";

const LANG_COLORS = {
  ".js": "#f1e05a", ".ts": "#3178c6", ".tsx": "#3178c6", ".jsx": "#f1e05a",
  ".vue": "#41b883", ".css": "#563d7c", ".scss": "#c6538c", ".html": "#e34c26",
  ".json": "#a1a1a1", ".sql": "#e38c00", ".py": "#3572a5", ".sh": "#89e051",
  ".md": "#083fa1", ".yml": "#cb171e", ".yaml": "#cb171e", ".xml": "#0060ac",
  ".java": "#b07219", ".rb": "#701516", ".go": "#00add8", ".rs": "#dea584",
  ".svelte": "#ff3e00", ".graphql": "#e10098", ".tf": "#5c4ee5",
  ".ejs": "#a91e50", ".hbs": "#f7931e", "(no ext)": "#6e7681",
};

const ACCOUNT_COLORS = ["#58a6ff", "#f0883e", "#3fb950", "#bc8cff"];

function getColorForLang(ext) {
  return LANG_COLORS[ext] || "#8b949e";
}

function fmt(n) {
  const abs = Math.abs(n);
  if (abs >= 1000000) return (n / 1000000).toFixed(1) + "M";
  if (abs >= 1000) return (n / 1000).toFixed(1) + "K";
  return n.toLocaleString();
}

function animateCounter(el, target, prefix = "", duration = 900) {
  const startTime = performance.now();
  function update(now) {
    const t = Math.min((now - startTime) / duration, 1);
    const eased = 1 - Math.pow(1 - t, 3);
    el.textContent = prefix + fmt(Math.round(target * eased));
    if (t < 1) requestAnimationFrame(update);
  }
  requestAnimationFrame(update);
}

function initFilterButtons() {
  document.querySelectorAll("#periodFilter button").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelector("#periodFilter .active")?.classList.remove("active");
      btn.classList.add("active");
      currentPeriod = btn.dataset.period;
      loadStats();
    });
  });
}

async function loadStats() {
  document.getElementById("loading").style.display = "flex";
  document.getElementById("dashboard").style.display = "none";
  try {
    const res = await fetch(`/api/stats?period=${currentPeriod}`);
    const data = await res.json();
    renderDashboard(data);
  } catch (err) {
    document.getElementById("loading").innerHTML =
      `<span style="color:#f85149">Failed to load stats: ${err.message}</span>`;
  }
}

function renderDashboard(data) {
  document.getElementById("loading").style.display = "none";
  document.getElementById("dashboard").style.display = "block";
  document.getElementById("dateRange").textContent = `${data.since} → ${data.until}`;

  const s = data.summary;
  animateCounter(document.getElementById("totalCommits"), s.totalCommits);
  animateCounter(document.getElementById("totalAdded"), s.totalAdded, "+");
  animateCounter(document.getElementById("totalRemoved"), s.totalRemoved, "-");
  animateCounter(document.getElementById("netLines"), s.netLines, s.netLines >= 0 ? "+" : "");
  animateCounter(document.getElementById("totalFiles"), s.totalFiles);
  animateCounter(document.getElementById("totalRepos"), s.totalRepos);

  const st = data.streaks;
  document.getElementById("currentStreak").textContent = st.current;
  document.getElementById("longestStreak").textContent = st.longest;
  document.getElementById("avgCommits").textContent = st.avgCommitsPerDay;
  document.getElementById("mostProductiveDay").textContent = st.mostProductiveDay;
  document.getElementById("activeDays").textContent = st.activeDays;

  renderHeatmap(data.timeline, data.since, data.until);
  renderTimelineChart(data.timeline, data.since, data.until);
  renderLangChart(data.languages);
  renderLinesChart(data.dailyLines, data.since, data.until);
  renderCodingPatterns(data.codingPatterns);
  renderAccountChart(data.accountStats, data.authors);
  renderRepoPieChart(data.repos);
  renderRepoTable(data.repos);
  renderLangTable(data.languages);
  renderCommitFeed(data.recentCommits);
}

// ── GitHub-style Contribution Heatmap ─────────────────────────────────
function renderHeatmap(timeline, since, until) {
  const container = document.getElementById("heatmapContainer");
  const tooltip = document.getElementById("heatmapTooltip");
  container.innerHTML = "";

  const grid = document.createElement("div");
  grid.className = "heatmap-grid";

  const values = Object.values(timeline);
  const maxVal = Math.max(...values, 1);
  const q1 = maxVal * 0.25, q2 = maxVal * 0.5, q3 = maxVal * 0.75;

  const startDay = new Date(since);
  startDay.setDate(startDay.getDate() - startDay.getDay()); // align to Sunday

  for (let d = new Date(startDay); d <= new Date(until); d.setDate(d.getDate() + 1)) {
    const key = d.toISOString().split("T")[0];
    const count = timeline[key] || 0;
    const level = count === 0 ? 0 : count <= q1 ? 1 : count <= q2 ? 2 : count <= q3 ? 3 : 4;

    const cell = document.createElement("div");
    cell.className = "heatmap-cell";
    cell.setAttribute("data-level", level);

    cell.addEventListener("mouseenter", (e) => {
      const dateStr = new Date(key + "T12:00:00").toLocaleDateString("en-US", {
        weekday: "short", month: "short", day: "numeric", year: "numeric",
      });
      tooltip.textContent = `${count} commit${count !== 1 ? "s" : ""} · ${dateStr}`;
      tooltip.style.display = "block";
      tooltip.style.left = e.clientX + 12 + "px";
      tooltip.style.top = e.clientY - 36 + "px";
    });
    cell.addEventListener("mouseleave", () => { tooltip.style.display = "none"; });
    grid.appendChild(cell);
  }

  container.appendChild(grid);
}

// ── Commit Activity Bar Chart ─────────────────────────────────────────
function renderTimelineChart(timeline, since, until) {
  if (timelineChart) timelineChart.destroy();
  const labels = [], values = [];
  for (let d = new Date(since); d <= new Date(until); d.setDate(d.getDate() + 1)) {
    const key = d.toISOString().split("T")[0];
    labels.push(key);
    values.push(timeline[key] || 0);
  }
  timelineChart = new Chart(document.getElementById("timelineChart"), {
    type: "bar",
    data: {
      labels,
      datasets: [{
        label: "Commits",
        data: values,
        backgroundColor: "rgba(88,166,255,0.5)",
        hoverBackgroundColor: "rgba(88,166,255,0.85)",
        borderRadius: 3,
        borderSkipped: false,
      }],
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: chartTooltipDefaults({
          callbacks: {
            title: ([ctx]) => new Date(ctx.label).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
          },
        }),
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: {
            color: "#8b949e", font: { size: 10 }, maxTicksLimit: 12,
            callback: function (val) {
              return new Date(this.getLabelForValue(val)).toLocaleDateString("en-US", { month: "short", day: "numeric" });
            },
          },
        },
        y: { grid: { color: "rgba(48,54,61,0.3)" }, ticks: { color: "#8b949e", font: { size: 10 } }, beginAtZero: true },
      },
    },
  });
}

// ── Language Donut ────────────────────────────────────────────────────
function renderLangChart(languages) {
  if (langChart) langChart.destroy();
  const top = languages.slice(0, 8);
  const rest = languages.slice(8);
  if (rest.length) top.push({ extension: "Other", added: rest.reduce((s, l) => s + l.added, 0), removed: rest.reduce((s, l) => s + l.removed, 0) });

  langChart = new Chart(document.getElementById("langChart"), {
    type: "doughnut",
    data: {
      labels: top.map((l) => l.extension),
      datasets: [{ data: top.map((l) => l.added + l.removed), backgroundColor: top.map((l) => getColorForLang(l.extension)), borderWidth: 0, hoverOffset: 6 }],
    },
    options: {
      responsive: true, maintainAspectRatio: false, cutout: "60%",
      plugins: {
        legend: { position: "right", labels: { color: "#8b949e", font: { size: 11 }, padding: 8, usePointStyle: true, pointStyleWidth: 8 } },
        tooltip: chartTooltipDefaults({
          callbacks: { label: (ctx) => ` +${fmt(top[ctx.dataIndex].added)} / -${fmt(top[ctx.dataIndex].removed)}` },
        }),
      },
    },
  });
}

// ── Lines Over Time (Stacked Area) ────────────────────────────────────
function renderLinesChart(dailyLines, since, until) {
  if (linesChart) linesChart.destroy();
  const labels = [], addedData = [], removedData = [];
  for (let d = new Date(since); d <= new Date(until); d.setDate(d.getDate() + 1)) {
    const key = d.toISOString().split("T")[0];
    const day = dailyLines[key] || { added: 0, removed: 0 };
    labels.push(key);
    addedData.push(day.added);
    removedData.push(-day.removed);
  }
  linesChart = new Chart(document.getElementById("linesChart"), {
    type: "line",
    data: {
      labels,
      datasets: [
        { label: "Lines Added", data: addedData, borderColor: "#3fb950", backgroundColor: "rgba(63,185,80,0.12)", fill: true, tension: 0.3, pointRadius: 0, pointHoverRadius: 4, borderWidth: 2 },
        { label: "Lines Removed", data: removedData, borderColor: "#f85149", backgroundColor: "rgba(248,81,73,0.12)", fill: true, tension: 0.3, pointRadius: 0, pointHoverRadius: 4, borderWidth: 2 },
      ],
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: { labels: { color: "#8b949e", font: { size: 11 }, usePointStyle: true } },
        tooltip: chartTooltipDefaults({
          callbacks: {
            title: ([ctx]) => new Date(ctx.label).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
            label: (ctx) => ` ${ctx.dataset.label}: ${ctx.datasetIndex === 0 ? "+" : "-"}${fmt(Math.abs(ctx.raw))}`,
          },
        }),
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: {
            color: "#8b949e", font: { size: 10 }, maxTicksLimit: 12,
            callback: function (val) {
              return new Date(this.getLabelForValue(val)).toLocaleDateString("en-US", { month: "short", day: "numeric" });
            },
          },
        },
        y: {
          grid: { color: "rgba(48,54,61,0.3)" },
          ticks: { color: "#8b949e", font: { size: 10 }, callback: (v) => (v >= 0 ? "+" : "") + fmt(v) },
        },
      },
    },
  });
}

// ── Coding Patterns Heatmap (Hour × Day-of-week) ──────────────────────
function renderCodingPatterns(patterns) {
  const container = document.getElementById("patternsHeatmap");
  container.innerHTML = "";
  const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const maxVal = Math.max(...patterns.flat(), 1);

  // Empty corner
  container.appendChild(document.createElement("div"));

  // Hour headers
  for (let h = 0; h < 24; h++) {
    const el = document.createElement("div");
    el.className = "patterns-header";
    el.textContent = h % 6 === 0 ? `${h}h` : "";
    container.appendChild(el);
  }

  // Rows
  for (let dow = 0; dow < 7; dow++) {
    const label = document.createElement("div");
    label.className = "patterns-label";
    label.textContent = dayNames[dow];
    container.appendChild(label);

    for (let h = 0; h < 24; h++) {
      const val = patterns[dow][h];
      const cell = document.createElement("div");
      cell.className = "patterns-cell";
      if (val > 0) {
        const alpha = 0.12 + (val / maxVal) * 0.88;
        cell.style.background = `rgba(88,166,255,${alpha.toFixed(2)})`;
      }
      cell.title = `${dayNames[dow]} ${h}:00 — ${val} commit${val !== 1 ? "s" : ""}`;
      container.appendChild(cell);
    }
  }
}

// ── Commits by Account (Donut) ────────────────────────────────────────
function renderAccountChart(accountStats, authors) {
  if (accountChart) accountChart.destroy();
  const labels = authors.map((a) => a.split("@")[0]);
  const data = authors.map((a) => accountStats[a]?.commits || 0);

  accountChart = new Chart(document.getElementById("accountChart"), {
    type: "doughnut",
    data: {
      labels,
      datasets: [{ data, backgroundColor: ACCOUNT_COLORS.slice(0, authors.length), borderWidth: 0, hoverOffset: 6 }],
    },
    options: {
      responsive: true, maintainAspectRatio: false, cutout: "55%",
      plugins: {
        legend: { position: "bottom", labels: { color: "#8b949e", font: { size: 12 }, padding: 16, usePointStyle: true } },
        tooltip: chartTooltipDefaults({
          callbacks: {
            label: (ctx) => {
              const a = authors[ctx.dataIndex];
              const s = accountStats[a];
              return [` Commits: ${s.commits}`, ` +${fmt(s.added)} / -${fmt(s.removed)}`];
            },
          },
        }),
      },
    },
  });
}

// ── Lines by Repo Pie ─────────────────────────────────────────────────
function renderRepoPieChart(repos) {
  if (repoPieChart) repoPieChart.destroy();
  const top = repos.slice(0, 8);
  const palette = ["#58a6ff","#3fb950","#f0883e","#bc8cff","#f85149","#d29922","#39d353","#a371f7"];

  repoPieChart = new Chart(document.getElementById("repoPieChart"), {
    type: "doughnut",
    data: {
      labels: top.map((r) => r.repo.split("/")[1] || r.repo),
      datasets: [{ data: top.map((r) => r.linesAdded + r.linesRemoved), backgroundColor: palette, borderWidth: 0, hoverOffset: 6 }],
    },
    options: {
      responsive: true, maintainAspectRatio: false, cutout: "55%",
      plugins: {
        legend: { position: "bottom", labels: { color: "#8b949e", font: { size: 11 }, padding: 8, usePointStyle: true, pointStyleWidth: 8 } },
        tooltip: chartTooltipDefaults({
          callbacks: { label: (ctx) => ` +${fmt(top[ctx.dataIndex].linesAdded)} / -${fmt(top[ctx.dataIndex].linesRemoved)}` },
        }),
      },
    },
  });
}

// ── Repo Table ────────────────────────────────────────────────────────
function renderRepoTable(repos) {
  const maxLines = Math.max(...repos.map((r) => r.linesAdded + r.linesRemoved), 1);
  document.querySelector("#repoTable tbody").innerHTML = repos.map((r) => {
    const net = r.linesAdded - r.linesRemoved;
    const addedPct = (r.linesAdded / maxLines * 100).toFixed(1);
    const removedPct = (r.linesRemoved / maxLines * 100).toFixed(1);
    return `<tr>
      <td><strong>${r.repo}</strong></td>
      <td class="num">${r.commits}</td>
      <td class="num added">+${fmt(r.linesAdded)}</td>
      <td class="num removed">-${fmt(r.linesRemoved)}</td>
      <td class="num" style="color:${net >= 0 ? "var(--green)" : "var(--red)"}">${net >= 0 ? "+" : ""}${fmt(net)}</td>
      <td class="num">${r.filesChanged}</td>
      <td><div class="activity-bar"><div class="added-bar" style="width:${addedPct}%"></div><div class="removed-bar" style="width:${removedPct}%"></div></div></td>
    </tr>`;
  }).join("");
}

// ── Language Table ────────────────────────────────────────────────────
function renderLangTable(languages) {
  const total = languages.reduce((s, l) => s + l.added + l.removed, 0) || 1;
  document.querySelector("#langTable tbody").innerHTML = languages.slice(0, 20).map((l) => {
    const net = l.added - l.removed;
    const pct = ((l.added + l.removed) / total * 100).toFixed(1);
    const color = getColorForLang(l.extension);
    return `<tr>
      <td><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${color};margin-right:8px;vertical-align:middle"></span>${l.extension}</td>
      <td class="num added">+${fmt(l.added)}</td>
      <td class="num removed">-${fmt(l.removed)}</td>
      <td class="num" style="color:${net >= 0 ? "var(--green)" : "var(--red)"}">${net >= 0 ? "+" : ""}${fmt(net)}</td>
      <td class="num">${l.fileCount}</td>
      <td><div class="share-bar-wrap"><div class="share-bar" style="width:${pct}%;background:${color}"></div><span class="share-pct">${pct}%</span></div></td>
    </tr>`;
  }).join("");
}

// ── Recent Commits Feed ───────────────────────────────────────────────
function renderCommitFeed(commits) {
  document.getElementById("commitFeed").innerHTML = commits.map((c) => {
    const repo = c.repo.split("/")[1] || c.repo;
    const account = c.email.split("@")[0];
    return `<div class="commit-item">
      <span class="commit-hash">${c.hash}</span>
      <div class="commit-body">
        <div class="commit-msg" title="${escHtml(c.message)}">${escHtml(c.message)}</div>
        <div class="commit-meta">
          <span class="commit-repo-tag">${repo}</span>
          ${account} · ${timeAgo(new Date(c.date))}
        </div>
      </div>
    </div>`;
  }).join("");
}

// ── Helpers ───────────────────────────────────────────────────────────
function chartTooltipDefaults(overrides = {}) {
  return {
    backgroundColor: "#1c2129",
    borderColor: "#30363d",
    borderWidth: 1,
    titleColor: "#e6edf3",
    bodyColor: "#8b949e",
    cornerRadius: 6,
    ...overrides,
  };
}

function timeAgo(date) {
  const s = Math.floor((Date.now() - date) / 1000);
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d ago`;
  return `${Math.floor(d / 30)}mo ago`;
}

function escHtml(str) {
  const d = document.createElement("div");
  d.textContent = str;
  return d.innerHTML;
}

// Init
initFilterButtons();
loadStats();
