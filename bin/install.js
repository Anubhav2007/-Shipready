#!/usr/bin/env node

/**
 * shipready installer
 * Detects installed AI coding agents and installs the shipready skill
 * to the correct location for each one.
 *
 * Supports: Claude Code, Cursor, Windsurf, Cline, GitHub Copilot, Codex (AGENTS.md)
 *
 * Usage:
 *   node bin/install.js                  — auto-detect and install to all found agents
 *   node bin/install.js --agent cursor   — install to a specific agent only
 *   node bin/install.js --uninstall      — remove shipready from all agents
 *   node bin/install.js --check          — show what's installed, don't change anything
 *   node bin/install.js --dry-run        — simulate actions without modifying files
 *   node bin/install.js --help           — show usage instructions
 */

const fs   = require("fs");
const path = require("path");
const os   = require("os");

// ─── Config ──────────────────────────────────────────────────────────────────

const REPO_ROOT   = path.resolve(__dirname, "..");   // one level up from /bin
const VERSION     = "1.0.0";
const SKILL_NAME  = "shipready";
const REPO_URL    = "https://github.com/Anubhav2007/-Shipready";
const START_MARK  = "<!-- shipready:start -->";
const END_MARK    = "<!-- shipready:end -->";

const CURSOR_FRONTMATTER = `---
description: Production-grade Next.js + Prisma + PostgreSQL code generation and auditing rules across 8 dimensions (shipready)
globs:
alwaysApply: true
---

`;

const DIMENSIONS = [
  "security",
  "database",
  "error-handling",
  "api-design",
  "environment",
  "performance",
  "frontend",
  "devops",
];

const COMMAND_FILES = [
  "shipready.md",
  "shipready-db.md",
  "shipready-security.md",
  "shipready-score.md",
];

// The consolidated skill content for rule-based agents that read a single file
// (Cursor, Windsurf, Cline, Copilot, Codex).
function buildFlatSkill({ cursorFrontmatter = false } = {}) {
  const parts = [
    safeRead(path.join(REPO_ROOT, "SKILL.md")),
    ...COMMAND_FILES.map(f => safeRead(path.join(REPO_ROOT, "commands", f))),
    ...DIMENSIONS.map(d => safeRead(path.join(REPO_ROOT, "dimensions", `${d}.md`))),
    safeRead(path.join(REPO_ROOT, "templates", "nextjs-prisma-postgres.md")),
  ];
  const body = parts.filter(Boolean).join("\n\n---\n\n");
  return (cursorFrontmatter ? CURSOR_FRONTMATTER + body : body) + "\n";
}

function safeRead(filePath) {
  try {
    const text = fs.readFileSync(filePath, "utf8").trim();
    return text.length > 0 ? text : null;
  } catch {
    return null;
  }
}

// ─── Marker block helpers (used by Cline, Copilot, Codex) ────────────────────

function isDirectory(p) {
  try { return fs.statSync(p).isDirectory(); }
  catch { return false; }
}

function hasMarkedBlock(filePath) {
  if (!fs.existsSync(filePath) || isDirectory(filePath)) return false;
  try {
    const content = fs.readFileSync(filePath, "utf8");
    return content.includes(START_MARK);
  } catch {
    return false;
  }
}

function upsertMarkedBlock(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const block = `${START_MARK}\n${content.trim()}\n${END_MARK}\n`;

  if (fs.existsSync(filePath)) {
    const existing = fs.readFileSync(filePath, "utf8");
    const startIdx = existing.indexOf(START_MARK);
    const endIdx   = startIdx !== -1 ? existing.indexOf(END_MARK, startIdx) : -1;

    if (startIdx !== -1 && endIdx !== -1) {
      // Slice-based replacement avoids special `$` pattern handling in String.prototype.replace
      const afterEnd = endIdx + END_MARK.length;
      const updated = existing.slice(0, startIdx) + block.trim() + existing.slice(afterEnd);
      fs.writeFileSync(filePath, updated, "utf8");
    } else if (startIdx !== -1) {
      // Start marker present without matching end marker — replace from start marker onward
      const updated = existing.slice(0, startIdx) + block;
      fs.writeFileSync(filePath, updated, "utf8");
    } else {
      const separator = existing.length === 0 ? "" : existing.endsWith("\n") ? "\n" : "\n\n";
      fs.appendFileSync(filePath, `${separator}${block}`, "utf8");
    }
  } else {
    fs.writeFileSync(filePath, block, "utf8");
  }
}

function removeMarkedBlock(filePath) {
  if (!fs.existsSync(filePath) || isDirectory(filePath)) return false;
  const content = fs.readFileSync(filePath, "utf8");
  const startIdx = content.indexOf(START_MARK);
  if (startIdx === -1) return false;

  const endIdx = content.indexOf(END_MARK, startIdx);
  let cleaned;
  if (endIdx !== -1) {
    cleaned = (content.slice(0, startIdx) + content.slice(endIdx + END_MARK.length)).trim();
  } else {
    cleaned = content.slice(0, startIdx).trim();
  }

  if (cleaned) {
    fs.writeFileSync(filePath, cleaned + "\n", "utf8");
  } else {
    fs.unlinkSync(filePath);
  }
  return true;
}

// ─── Agent definitions ───────────────────────────────────────────────────────

const HOME = os.homedir();
const CWD  = process.cwd();

function getClineTargets() {
  const targets = [];
  const cwdPath = path.join(CWD, ".clinerules");
  if (fs.existsSync(cwdPath)) {
    if (isDirectory(cwdPath)) {
      targets.push({ path: path.join(cwdPath, `${SKILL_NAME}.md`), mode: "file" });
    } else {
      targets.push({ path: cwdPath, mode: "block" });
    }
  }
  const homePath = path.join(HOME, ".clinerules");
  if (isDirectory(homePath)) {
    targets.push({ path: path.join(homePath, `${SKILL_NAME}.md`), mode: "file" });
  } else {
    targets.push({ path: homePath, mode: "block" });
  }
  // Deduplicate if CWD === HOME
  return targets.filter((t, i, arr) => arr.findIndex(x => x.path === t.path) === i);
}

const AGENTS = {
  claudeCode: {
    label: "Claude Code",
    emoji: "🤖",
    detect() {
      return (
        fs.existsSync(path.join(HOME, ".claude")) ||
        fs.existsSync(path.join(HOME, ".claude", "settings.json"))
      );
    },
    getTargets() {
      return [path.join(HOME, ".claude", "skills", SKILL_NAME)];
    },
    getInstalledPaths() {
      const skillDir = path.join(HOME, ".claude", "skills", SKILL_NAME);
      return fs.existsSync(path.join(skillDir, "SKILL.md")) || fs.existsSync(skillDir)
        ? [skillDir]
        : [];
    },
    install() {
      const skillDir = path.join(HOME, ".claude", "skills", SKILL_NAME);
      fs.mkdirSync(skillDir, { recursive: true });

      // Claude Code automatically discovers skills under ~/.claude/skills/<name>/SKILL.md
      copyDir(path.join(REPO_ROOT, "commands"),   path.join(skillDir, "commands"));
      copyDir(path.join(REPO_ROOT, "dimensions"), path.join(skillDir, "dimensions"));
      copyDir(path.join(REPO_ROOT, "templates"),  path.join(skillDir, "templates"));
      copyFile(path.join(REPO_ROOT, "SKILL.md"),  path.join(skillDir, "SKILL.md"));

      return skillDir;
    },
    uninstall() {
      const skillDir = path.join(HOME, ".claude", "skills", SKILL_NAME);
      removeDir(skillDir);

      // Clean up legacy `skills` entry if an older version of this installer added it
      const settingsPath = path.join(HOME, ".claude", "settings.json");
      if (fs.existsSync(settingsPath)) {
        try {
          const settings = JSON.parse(fs.readFileSync(settingsPath, "utf8"));
          if (Array.isArray(settings.skills) && settings.skills.includes(SKILL_NAME)) {
            settings.skills = settings.skills.filter(s => s !== SKILL_NAME);
            if (settings.skills.length === 0) delete settings.skills;
            fs.writeFileSync(settingsPath, JSON.stringify(settings, null, 2) + "\n", "utf8");
          }
        } catch { /* ignore unparseable settings.json */ }
      }
    },
    installedAt() {
      return path.join(HOME, ".claude", "skills", SKILL_NAME);
    },
  },

  cursor: {
    label: "Cursor",
    emoji: "🖱️",
    detect() {
      return (
        fs.existsSync(path.join(CWD, ".cursor")) ||
        fs.existsSync(path.join(HOME, ".cursor"))
      );
    },
    getTargets() {
      const targets = [path.join(HOME, ".cursor", "rules", `${SKILL_NAME}.mdc`)];
      const projectTarget = path.join(CWD, ".cursor", "rules", `${SKILL_NAME}.mdc`);
      if (fs.existsSync(path.join(CWD, ".cursor")) && projectTarget !== targets[0]) {
        targets.push(projectTarget);
      }
      return targets;
    },
    getInstalledPaths() {
      const candidates = [
        path.join(HOME, ".cursor", "rules", `${SKILL_NAME}.mdc`),
        path.join(CWD,  ".cursor", "rules", `${SKILL_NAME}.mdc`),
        // Legacy .md locations from earlier installer versions
        path.join(HOME, ".cursor", "rules", `${SKILL_NAME}.md`),
        path.join(CWD,  ".cursor", "rules", `${SKILL_NAME}.md`),
      ];
      return [...new Set(candidates)].filter(p => fs.existsSync(p));
    },
    install() {
      const targets = this.getTargets();
      const content = buildFlatSkill({ cursorFrontmatter: true });

      for (const filePath of targets) {
        fs.mkdirSync(path.dirname(filePath), { recursive: true });
        fs.writeFileSync(filePath, content, "utf8");
        // Remove legacy .md file if upgrading to .mdc
        safeRemove(filePath.replace(/\.mdc$/, ".md"));
      }
      return targets[targets.length - 1];
    },
    uninstall() {
      for (const p of this.getInstalledPaths()) {
        safeRemove(p);
      }
    },
    installedAt() {
      const installed = this.getInstalledPaths();
      return installed[0] || path.join(HOME, ".cursor", "rules", `${SKILL_NAME}.mdc`);
    },
  },

  windsurf: {
    label: "Windsurf",
    emoji: "🌊",
    detect() {
      return (
        fs.existsSync(path.join(CWD, ".windsurf")) ||
        fs.existsSync(path.join(HOME, ".windsurf"))
      );
    },
    getTargets() {
      const targets = [path.join(HOME, ".windsurf", "rules", `${SKILL_NAME}.md`)];
      const projectTarget = path.join(CWD, ".windsurf", "rules", `${SKILL_NAME}.md`);
      if (fs.existsSync(path.join(CWD, ".windsurf")) && projectTarget !== targets[0]) {
        targets.push(projectTarget);
      }
      return targets;
    },
    getInstalledPaths() {
      const candidates = [
        path.join(HOME, ".windsurf", "rules", `${SKILL_NAME}.md`),
        path.join(CWD,  ".windsurf", "rules", `${SKILL_NAME}.md`),
      ];
      return [...new Set(candidates)].filter(p => fs.existsSync(p));
    },
    install() {
      const targets = this.getTargets();
      const content = buildFlatSkill();

      for (const filePath of targets) {
        fs.mkdirSync(path.dirname(filePath), { recursive: true });
        fs.writeFileSync(filePath, content, "utf8");
      }
      return targets[targets.length - 1];
    },
    uninstall() {
      for (const p of this.getInstalledPaths()) {
        safeRemove(p);
      }
    },
    installedAt() {
      const installed = this.getInstalledPaths();
      return installed[0] || path.join(HOME, ".windsurf", "rules", `${SKILL_NAME}.md`);
    },
  },

  cline: {
    label: "Cline",
    emoji: "⚡",
    detect() {
      return (
        fs.existsSync(path.join(CWD, ".clinerules")) ||
        fs.existsSync(path.join(HOME, ".clinerules"))
      );
    },
    getTargets() {
      return getClineTargets().map(t => t.path);
    },
    getInstalledPaths() {
      const candidates = [];
      for (const base of [path.join(CWD, ".clinerules"), path.join(HOME, ".clinerules")]) {
        if (isDirectory(base)) {
          const ruleFile = path.join(base, `${SKILL_NAME}.md`);
          if (fs.existsSync(ruleFile)) candidates.push(ruleFile);
        } else if (hasMarkedBlock(base)) {
          candidates.push(base);
        }
      }
      return [...new Set(candidates)];
    },
    install() {
      const targets = getClineTargets();
      const content = buildFlatSkill();

      for (const target of targets) {
        if (target.mode === "file") {
          fs.mkdirSync(path.dirname(target.path), { recursive: true });
          fs.writeFileSync(target.path, content, "utf8");
        } else {
          upsertMarkedBlock(target.path, content);
        }
      }
      return targets[0].path;
    },
    uninstall() {
      for (const base of [...new Set([path.join(CWD, ".clinerules"), path.join(HOME, ".clinerules")])]) {
        if (isDirectory(base)) {
          safeRemove(path.join(base, `${SKILL_NAME}.md`));
        } else {
          removeMarkedBlock(base);
        }
      }
    },
    installedAt() {
      const installed = this.getInstalledPaths();
      return installed[0] || path.join(HOME, ".clinerules");
    },
  },

  copilot: {
    label: "GitHub Copilot",
    emoji: "🐙",
    detect() {
      return fs.existsSync(path.join(CWD, ".github"));
    },
    getTargets() {
      return [path.join(CWD, ".github", "copilot-instructions.md")];
    },
    getInstalledPaths() {
      const target = path.join(CWD, ".github", "copilot-instructions.md");
      return hasMarkedBlock(target) ? [target] : [];
    },
    install() {
      const target = path.join(CWD, ".github", "copilot-instructions.md");
      upsertMarkedBlock(target, buildFlatSkill());
      return target;
    },
    uninstall() {
      removeMarkedBlock(path.join(CWD, ".github", "copilot-instructions.md"));
    },
    installedAt() {
      return path.join(CWD, ".github", "copilot-instructions.md");
    },
  },

  codex: {
    label: "Codex / OpenAI",
    emoji: "🧠",
    detect() {
      return fs.existsSync(path.join(CWD, "AGENTS.md"));
    },
    getTargets() {
      return [path.join(CWD, "AGENTS.md")];
    },
    getInstalledPaths() {
      const target = path.join(CWD, "AGENTS.md");
      return hasMarkedBlock(target) ? [target] : [];
    },
    install() {
      const target = path.join(CWD, "AGENTS.md");
      upsertMarkedBlock(target, buildFlatSkill());
      return target;
    },
    uninstall() {
      removeMarkedBlock(path.join(CWD, "AGENTS.md"));
    },
    installedAt() {
      return path.join(CWD, "AGENTS.md");
    },
  },
};

// ─── File helpers ─────────────────────────────────────────────────────────────

function copyFile(src, dest) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
}

function copyDir(src, dest) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath  = path.join(src,  entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function removeDir(dirPath) {
  if (!fs.existsSync(dirPath)) return;
  fs.rmSync(dirPath, { recursive: true, force: true });
}

function safeRemove(filePath) {
  try { if (fs.existsSync(filePath)) fs.unlinkSync(filePath); }
  catch { /* ignore */ }
}

// ─── CLI helpers ──────────────────────────────────────────────────────────────

const RESET  = "\x1b[0m";
const BOLD   = "\x1b[1m";
const GREEN  = "\x1b[32m";
const YELLOW = "\x1b[33m";
const RED    = "\x1b[31m";
const CYAN   = "\x1b[36m";
const DIM    = "\x1b[2m";

function log(msg)       { console.log(msg); }
function success(msg)   { console.log(`${GREEN}✅ ${msg}${RESET}`); }
function warn(msg)      { console.log(`${YELLOW}⚠️  ${msg}${RESET}`); }
function error(msg)     { console.error(`${RED}❌ ${msg}${RESET}`); }
function info(msg)      { console.log(`${CYAN}   ${msg}${RESET}`); }
function dim(msg)       { console.log(`${DIM}   ${msg}${RESET}`); }
function header(msg)    { console.log(`\n${BOLD}${msg}${RESET}\n`); }
function separator()    { console.log(`${DIM}${"─".repeat(50)}${RESET}`); }

function printBanner() {
  console.log(`
${BOLD}${CYAN}🚢 shipready installer v${VERSION}${RESET}
${DIM}Generate production-grade apps from one sentence${RESET}
`);
}

function printHelp() {
  log(`Usage:
  node bin/install.js                  Auto-detect and install to all found agents
  node bin/install.js --agent <name>   Install to (or uninstall from) a specific agent
  node bin/install.js --check, -c      Show installation status without changing files
  node bin/install.js --dry-run, -d    Simulate install/uninstall without changing files
  node bin/install.js --uninstall, -u  Remove shipready from detected agents
  node bin/install.js --help, -h       Show this help message

Agent keys:
  ${Object.keys(AGENTS).join(", ")}
`);
}

// ─── Modes ────────────────────────────────────────────────────────────────────

function runInstall(targetAgent, dryRun = false) {
  const found = [];

  for (const [key, agent] of Object.entries(AGENTS)) {
    if (targetAgent && key !== targetAgent) continue;

    const isDetected = agent.detect();
    if (!targetAgent && !dryRun && !isDetected) continue;

    const detectStatus = isDetected ? `${GREEN}detected${RESET}` : `${DIM}not detected${RESET}`;
    log(`${agent.emoji} ${BOLD}${agent.label}${RESET} (${detectStatus})...`);
    try {
      const targets = agent.getTargets();
      if (dryRun) {
        success(`[DRY RUN] Would install to ${DIM}${targets[targets.length - 1]}${RESET}`);
        if (key === "claudeCode") {
          dim(`Would create directory: ${targets[0]}`);
          dim(`Would copy SKILL.md, commands/, dimensions/, templates/`);
        } else if (key === "cursor") {
          for (const t of targets) {
            dim(`Would write consolidated Cursor rule (.mdc with frontmatter): ${t}`);
          }
        } else if (key === "windsurf") {
          for (const t of targets) {
            dim(`Would write consolidated Windsurf rule: ${t}`);
          }
        } else if (key === "cline") {
          for (const t of getClineTargets()) {
            dim(t.mode === "file"
              ? `Would write rule file: ${t.path}`
              : `Would write or update marked block in: ${t.path}`);
          }
        } else {
          for (const t of targets) {
            dim(`Would write or update marked block in: ${t}`);
          }
        }
        found.push(agent.label);
      } else {
        const actualPath = agent.install();
        success(`Installed to ${DIM}${actualPath}${RESET}`);
        found.push(agent.label);
      }
    } catch (err) {
      error(`Failed to install for ${agent.label}: ${err.message}`);
    }
    separator();
  }

  if (found.length === 0) {
    warn("No supported AI coding agents detected.");
    log("\nSupported agents: Claude Code, Cursor, Windsurf, Cline, GitHub Copilot, Codex");
    log(`\nTo install manually for a specific agent:`);
    log(`  node bin/install.js --agent claudeCode`);
    log(`  node bin/install.js --agent cursor`);
    return;
  }

  if (dryRun) {
    log(`\n${BOLD}${GREEN}🚢 shipready dry-run install simulation complete for: ${found.join(", ")}${RESET}\n`);
  } else {
    log(`\n${BOLD}${GREEN}🚢 shipready installed for: ${found.join(", ")}${RESET}`);
    log(`\n${BOLD}Try it:${RESET}`);
    info(`/shipready "your app description"`);
    info(`/shipready "restaurant booking app with admin panel"`);
    info(`/shipready "SaaS waitlist with email capture"`);
    log(`\n${DIM}Docs: ${REPO_URL}${RESET}\n`);
  }
}

function runUninstall(targetAgent, dryRun = false) {
  const removed = [];

  for (const [key, agent] of Object.entries(AGENTS)) {
    if (targetAgent && key !== targetAgent) continue;

    const installedPaths = agent.getInstalledPaths();
    const exists = installedPaths.length > 0;

    if (!exists && !targetAgent && !dryRun) continue;

    const existsStatus = exists ? `${GREEN}installed${RESET}` : `${DIM}not installed${RESET}`;
    log(`${agent.emoji} ${BOLD}${agent.label}${RESET} (${existsStatus}) — removing...`);
    try {
      if (dryRun) {
        if (exists) {
          success(`[DRY RUN] Would remove from ${DIM}${installedPaths.join(", ")}${RESET}`);
          removed.push(agent.label);
        } else {
          dim(`Nothing installed to remove.`);
        }
      } else if (exists) {
        agent.uninstall();
        success(`Removed from ${DIM}${installedPaths.join(", ")}${RESET}`);
        removed.push(agent.label);
      } else {
        dim(`Nothing installed to remove.`);
      }
    } catch (err) {
      error(`Failed to uninstall from ${agent.label}: ${err.message}`);
    }
    separator();
  }

  if (removed.length === 0) {
    warn("shipready was not found on this machine.");
  } else if (dryRun) {
    log(`\n${BOLD}${GREEN}🗑️  shipready dry-run uninstall simulation complete for: ${removed.join(", ")}${RESET}\n`);
  } else {
    log(`\n${BOLD}${GREEN}🗑️  shipready removed from: ${removed.join(", ")}${RESET}\n`);
  }
}

function runCheck() {
  header("shipready installation status");

  let anyFound = false;

  for (const [, agent] of Object.entries(AGENTS)) {
    const agentDetected  = agent.detect();
    const installedPaths = agent.getInstalledPaths();
    const isInstalled    = installedPaths.length > 0;

    const agentStatus = agentDetected ? `${GREEN}found${RESET}` : `${DIM}not found${RESET}`;
    const skillStatus = isInstalled
      ? `${GREEN}✓ installed${RESET}`
      : agentDetected
        ? `${YELLOW}✗ not installed${RESET}`
        : `${DIM}—${RESET}`;

    log(`${agent.emoji}  ${BOLD}${agent.label.padEnd(20)}${RESET} agent: ${agentStatus}   skill: ${skillStatus}`);
    if (isInstalled) {
      for (const p of installedPaths) dim(p);
      anyFound = true;
    }
  }

  log("");

  if (!anyFound) {
    warn("shipready is not installed anywhere.");
    log(`Run ${CYAN}node bin/install.js${RESET} to install.`);
  } else {
    success("shipready is active. Try: /shipready your app description");
  }
  log("");
}

// ─── Entry point ─────────────────────────────────────────────────────────────

function main() {
  printBanner();

  const args      = process.argv.slice(2);
  const showHelp  = args.includes("--help")      || args.includes("-h");
  const uninstall = args.includes("--uninstall") || args.includes("-u");
  const check     = args.includes("--check")     || args.includes("-c");
  const dryRun    = args.includes("--dry-run")   || args.includes("-d");
  const agentFlag = args.indexOf("--agent");

  if (showHelp) {
    printHelp();
    return;
  }

  let targetAgent = null;
  if (agentFlag !== -1) {
    const value = args[agentFlag + 1];
    if (!value || value.startsWith("-")) {
      error(`Missing value for --agent.`);
      log(`\nValid agent keys: ${Object.keys(AGENTS).join(", ")}`);
      process.exit(1);
    }
    if (!AGENTS[value]) {
      error(`Unknown agent: "${value}"`);
      log(`\nValid agent keys: ${Object.keys(AGENTS).join(", ")}`);
      process.exit(1);
    }
    targetAgent = value;
  }

  if (check) {
    runCheck();
  } else if (uninstall) {
    header(dryRun
      ? (targetAgent ? `[DRY RUN] Simulating uninstall from ${AGENTS[targetAgent].label}...` : "[DRY RUN] Simulating uninstall from all agents...")
      : (targetAgent ? `Uninstalling from ${AGENTS[targetAgent].label}...` : "Uninstalling from all agents...")
    );
    runUninstall(targetAgent, dryRun);
  } else {
    header(dryRun
      ? (targetAgent ? `[DRY RUN] Simulating installation to ${AGENTS[targetAgent].label}...` : "[DRY RUN] Simulating installation to all agents...")
      : (targetAgent ? `Installing to ${AGENTS[targetAgent].label}...` : "Detecting AI coding agents...")
    );
    runInstall(targetAgent, dryRun);
  }
}

main();
