#!/usr/bin/env node

/**
 * Interactive setup wizard for Git Stats Dashboard.
 * Run: node setup.js
 * Generates a config.json based on your answers.
 */

const readline = require("readline");
const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");

const CONFIG_PATH = path.join(__dirname, "config.json");

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

function ask(question) {
  return new Promise((resolve) => rl.question(question, resolve));
}

function bold(str) {
  return `\x1b[1m${str}\x1b[0m`;
}

function green(str) {
  return `\x1b[32m${str}\x1b[0m`;
}

function cyan(str) {
  return `\x1b[36m${str}\x1b[0m`;
}

function dim(str) {
  return `\x1b[2m${str}\x1b[0m`;
}

function discoverEmailsFromPath(scanPath) {
  const expanded = scanPath.replace(/^~/, process.env.HOME);
  if (!fs.existsSync(expanded)) return [];
  try {
    const gitDirs = execSync(
      `find "${expanded}" -maxdepth 5 -name ".git" -type d 2>/dev/null`,
      { encoding: "utf-8", timeout: 8000 }
    )
      .trim()
      .split("\n")
      .filter(Boolean)
      .map((g) => path.dirname(g))
      .filter(
        (p) => !p.includes("node_modules") && !p.includes(".cache")
      );

    const emails = new Set();
    const since = new Date(Date.now() - 90 * 86400000)
      .toISOString()
      .split("T")[0];

    for (const repo of gitDirs.slice(0, 20)) {
      try {
        const out = execSync(
          `git -C "${repo}" log --format='%ae' --since="${since}" 2>/dev/null`,
          { encoding: "utf-8", timeout: 3000 }
        );
        out
          .trim()
          .split("\n")
          .filter(Boolean)
          .forEach((e) => {
            if (!e.includes("[bot]") && !e.includes("noreply")) {
              emails.add(e.toLowerCase());
            }
          });
      } catch {
        // skip
      }
    }
    return [...emails];
  } catch {
    return [];
  }
}

async function main() {
  console.log("\n" + bold("  Git Stats Dashboard — Setup Wizard") + "\n");
  console.log(
    dim(
      "  This will create a config.json file with your personal settings.\n"
    )
  );

  // Check for existing config
  if (fs.existsSync(CONFIG_PATH)) {
    const overwrite = await ask(
      `  ${cyan("?")} config.json already exists. Overwrite? ${dim("[y/N]")} `
    );
    if (!overwrite.trim().toLowerCase().startsWith("y")) {
      console.log("\n  Keeping existing config. Run " + bold("npm start") + " to launch.\n");
      rl.close();
      return;
    }
    console.log();
  }

  // ── Step 1: Scan roots ──────────────────────────────────────────────
  console.log(bold("  Step 1 — Repository scan paths"));
  console.log(
    dim(
      "  Enter the directories where your git repos live (one per line).\n  Press Enter on an empty line when done.\n"
    )
  );

  const scanRoots = [];
  while (true) {
    const input = await ask(
      `  ${cyan("+")} Path ${dim(`(e.g. ~/Desktop/projects)`)}${scanRoots.length > 0 ? " or Enter to continue" : ""}: `
    );
    const trimmed = input.trim();
    if (!trimmed) {
      if (scanRoots.length === 0) {
        console.log(dim("  Please enter at least one path.\n"));
        continue;
      }
      break;
    }
    const expanded = trimmed.replace(/^~/, process.env.HOME);
    if (!fs.existsSync(expanded)) {
      console.log(dim(`  ⚠  Path not found: ${expanded} — added anyway.\n`));
    } else {
      console.log(dim(`  ✓  Found: ${expanded}\n`));
    }
    scanRoots.push(trimmed);
  }

  // ── Step 2: Auto-discover emails ───────────────────────────────────
  console.log("\n" + bold("  Step 2 — Git author emails"));

  let discovered = [];
  if (scanRoots.length > 0) {
    process.stdout.write(dim("  Scanning repos for commit emails..."));
    for (const root of scanRoots) {
      discovered = [...new Set([...discovered, ...discoverEmailsFromPath(root)])];
    }
    console.log(dim(" done.\n"));
  }

  if (discovered.length > 0) {
    console.log(dim("  Discovered emails in your repos:\n"));
    discovered.forEach((e, i) => console.log(`    ${dim(`${i + 1}.`)} ${e}`));
    console.log();
  }

  console.log(
    dim(
      "  Enter the email addresses you commit with (one per line).\n  Press Enter on an empty line when done.\n"
    )
  );

  const authors = [];
  // Pre-fill suggestions
  for (const email of discovered.slice(0, 5)) {
    const confirm = await ask(`  ${cyan("?")} Include ${bold(email)}? ${dim("[Y/n]")} `);
    if (!confirm.trim().toLowerCase().startsWith("n")) {
      authors.push(email);
    }
  }

  // Allow manual additions
  while (true) {
    const extra = await ask(
      `  ${cyan("+")} Add another email${authors.length > 0 ? " or Enter to continue" : ""}: `
    );
    const trimmed = extra.trim();
    if (!trimmed) {
      if (authors.length === 0) {
        console.log(dim("  Please add at least one email.\n"));
        continue;
      }
      break;
    }
    authors.push(trimmed);
  }

  // ── Step 3: Port ───────────────────────────────────────────────────
  console.log("\n" + bold("  Step 3 — Server port"));
  const portInput = await ask(
    `  ${cyan("?")} Port ${dim("[default: 3847]")}: `
  );
  const port = parseInt(portInput.trim()) || 3847;

  // ── Write config ───────────────────────────────────────────────────
  const config = { authors, scanRoots, port };
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2) + "\n");

  console.log("\n  " + green("✓") + " Created config.json:\n");
  console.log(dim("  " + JSON.stringify(config, null, 2).split("\n").join("\n  ")));
  console.log(
    "\n  " +
      bold("All set!") +
      " Run " +
      bold("npm start") +
      " then open " +
      cyan(`http://localhost:${port}`) +
      "\n"
  );

  rl.close();
}

main().catch((err) => {
  console.error(err);
  rl.close();
  process.exit(1);
});
