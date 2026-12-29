import { cancel, confirm, intro, isCancel, log, note, outro, select, spinner, text } from "@clack/prompts";
import { isDeepStrictEqual } from "node:util";

import { applyFixes, collectDoctorFindings, finalizeWorkspaceMetadata, findingSeverity, loadConfig } from "../doctor.js";
import { gitInit, gitStatus, isGitRepo, isRepoSubdirectory } from "../repo.js";
import { buildPlan } from "../plan.js";
import { normalizePath, workspaceRootError } from "../config.js";
import { initNextStepText, setupHandoffPrompt } from "../templates.js";
import { animateLogo } from "./logo.js";
import { detectAgents, launchAgent } from "./launcher.js";
import { makeTheme } from "./theme.js";

export function planTreeLines(plan, { color }) {
  const theme = makeTheme({ color });
  return plan.actions.map((action) => {
    const verb = action.verb.padEnd(8);
    return `${color ? theme.green(verb) : verb} ${action.target}`;
  });
}

// The outro's pasteable handoff prompt must stand out: prompt lines render in
// brand orange, the surrounding guidance dims. Without color this is exactly
// initNextStepText, byte for byte — the plain CLI path shares that text.
export function renderNextStepText(root, { color, prompt = setupHandoffPrompt(root), showClaude = true }) {
  const text = initNextStepText(root, prompt, showClaude);
  if (!color) {
    return text;
  }

  const theme = makeTheme({ color });
  const promptLines = new Set(prompt?.split("\n").map((line) => `  ${line}`));
  return text
    .split("\n")
    .map((line) => {
      if (line === "") {
        return line;
      }
      return promptLines.has(line) ? theme.orange(line) : theme.dim(line);
    })
    .join("\n");
}

export function summarizeDoctorPass(findings) {
  const remaining = findings.filter((finding) => findingSeverity(finding) !== "advisory");
  const advisories = findings.filter((finding) => findingSeverity(finding) === "advisory");
  if (remaining.length > 0) {
    return { healthy: false, summary: `doctor · ${pluralize(remaining.length, "issue", "issues")} remaining`, remaining };
  }
  const advisorySuffix = advisories.length > 0 ? ` · ${pluralize(advisories.length, "advisory", "advisories")}` : "";
  return { healthy: true, summary: `doctor · 0 issues · workspace healthy${advisorySuffix}`, remaining };
}

export async function runInteractiveInit({ cwd, templateName = "standard", color = true, force = false, here = false, root, io = {} }) {
  // The io seam lets tests drive prompts and agent launches without a TTY.
  const ui = {
    isCancel, cancel, text, confirm, select, detectAgents, launchAgent, gitInit,
    stdout: process.stdout, intro, note, log, outro, spinner,
    ...io
  };

  await animateLogo(ui.stdout, { color });
  const theme = makeTheme({ color });
  ui.stdout.write(`${theme.dim("the agentic repo standard")}\n\n`);

  ui.intro("atlas init");

  const inRepo = await isGitRepo(cwd);
  if (inRepo && !here) {
    const location = await isRepoSubdirectory(cwd);
    if (location.subdirectory) {
      ui.note(`This directory is inside ${location.toplevel}.`, "repository root");
      const proceed = await ui.confirm({ message: "Scaffold a nested workspace here instead of at the root?", initialValue: false });
      if (ui.isCancel(proceed)) {
        ui.cancel("Cancelled. Nothing written.");
        return 130;
      }
      if (!proceed) {
        ui.cancel("Nothing written. Run atlas init from the repository root.");
        return 0;
      }
    }
  }

  const workspaceRoot = await resolveWorkspaceRoot(ui, cwd, root);
  if (workspaceRoot === null) {
    ui.cancel("Cancelled. Nothing written.");
    return 130;
  }

  if (!inRepo) {
    ui.note("Atlas needs a git repository to scaffold into.", "no git repository");
    const initRepo = await ui.confirm({ message: "Initialize a git repository here?", initialValue: false });
    if (ui.isCancel(initRepo)) {
      ui.cancel("Cancelled. Nothing written.");
      return 130;
    }
    if (!initRepo) {
      ui.cancel("Nothing written. Run git init first, then atlas init.");
      return 2;
    }
    try {
      await ui.gitInit(cwd);
    } catch (error) {
      ui.cancel(`Could not initialize a git repository: ${error?.message ?? error}. No Atlas files written.`);
      return 2;
    }
    ui.log.success("Initialized empty git repository.");
  }

  const noWrites = inRepo ? "Nothing written." : "Git repository initialized. No Atlas files written.";

  const scan = ui.spinner();
  scan.start("scanning repository…");
  const plan = await buildPlan(cwd, { templateName, root: workspaceRoot });
  scan.stop("Repository scanned");

  if (plan.conflicts.length > 0) {
    for (const conflict of plan.conflicts) {
      ui.log.error(`[${conflict.code}] ${conflict.message}`);
    }
    ui.cancel(`Manual conflicts must be resolved before Atlas can write. ${noWrites}`);
    return 2;
  }

  for (const notice of plan.notices) ui.log.warn(`[${notice.code}] ${notice.message}`);

  if (plan.actions.length === 0) {
    ui.note("Already up to date. Nothing to write.", "atlas");
    ui.outro(renderNextStepText(plan.root, { color, prompt: plan.setupPrompt, showClaude: plan.showClaude }));
    return 0;
  }

  if (!force) {
    const status = await gitStatus(cwd);
    if (status) {
      ui.note("Your git worktree has uncommitted changes.", "dirty worktree");
      const proceed = await ui.confirm({ message: "Write Atlas files anyway?", initialValue: false });
      if (ui.isCancel(proceed)) {
        ui.cancel(`Cancelled. ${noWrites}`);
        return 130;
      }
      if (!proceed) {
        ui.cancel(`Cancelled. ${noWrites}`);
        return 0;
      }
    }
  }

  ui.note(planTreeLines(plan, { color }).join("\n"), `${plan.root}/ workspace · template ${plan.templateName}`);

  const ok = await ui.confirm({ message: `Write ${plan.actions.length} files to ${plan.root}/?`, initialValue: true });
  if (ui.isCancel(ok)) {
    ui.cancel(`Cancelled. ${noWrites}`);
    return 130;
  }
  if (!ok) {
    ui.cancel(`Cancelled. ${noWrites}`);
    return 0;
  }

  // A directory created during confirmation may belong to another workflow.
  if (plan.fixable.some((finding) => finding.code === "missing-config")) {
    const current = await buildPlan(cwd, { templateName, root: workspaceRoot });
    if (current.conflicts.length || !isDeepStrictEqual(current.fixable, plan.fixable)) {
      ui.cancel(`Workspace changed since the preview. Run atlas init again. ${noWrites}`);
      return 2;
    }
  }

  const write = ui.spinner();
  write.start(`writing ${plan.actions.length} files…`);
  await applyFixes(plan.fixable);
  const metadata = await finalizeWorkspaceMetadata(cwd);
  write.stop(`Workspace written to ${plan.root}/ · ${plan.actions.length} files`);

  for (const change of metadata) {
    if (!plan.actions.some((action) => action.target === change.target)) ui.log.success(`${change.verb} ${change.target}`);
  }
  const doctor = ui.spinner();
  doctor.start("running doctor…");
  const verdict = summarizeDoctorPass(await collectDoctorFindings(cwd, { root: plan.root }));
  doctor.stop(verdict.summary);
  for (const finding of verdict.remaining) {
    const report = findingSeverity(finding) === "manual" ? ui.log.error : ui.log.warn;
    report(`[${finding.code}] ${finding.message}`);
  }

  ui.outro(renderNextStepText(plan.root, { color, prompt: plan.setupPrompt, showClaude: plan.showClaude }));

  if (plan.setupPrompt) {
    await offerAgentLaunch(ui, plan.setupPrompt);
  }
  return 0;
}

// Returns the effective root, or null when the root question was cancelled.
async function resolveWorkspaceRoot(ui, cwd, requestedRoot) {
  const discovered = await loadConfig(cwd);
  if (discovered.exists) {
    return discovered.root;
  }

  if (requestedRoot !== undefined) {
    return normalizePath(requestedRoot.trim());
  }

  const answer = await ui.text({
    message: "Where should the Atlas workspace live?",
    initialValue: discovered.root,
    validate: (value) => {
      const error = workspaceRootError(value);
      return error ? `Workspace root ${error}` : undefined;
    }
  });
  if (ui.isCancel(answer)) {
    return null;
  }
  return normalizePath(answer.trim());
}

async function offerAgentLaunch(ui, prompt) {
  const agents = ui.detectAgents();
  if (agents.length === 0) {
    return;
  }

  const choice = await ui.select({
    message: "Launch an agent to finish setup?",
    options: [
      ...agents.map((agent) => ({ value: agent.name, label: agent.name })),
      { value: "skip", label: "Skip" }
    ],
    initialValue: "skip"
  });
  // Init already succeeded — cancelling the launcher is a skip, not an interrupt.
  if (ui.isCancel(choice) || choice === "skip") {
    return;
  }

  const agent = agents.find((entry) => entry.name === choice);
  const result = await ui.launchAgent(agent, prompt);
  if (result.error) {
    ui.log.warn(`Could not launch ${agent.name}: ${result.error.message}. Paste the prompt above instead.`);
  } else if (result.code !== 0) {
    ui.log.warn(`${agent.name} exited with ${result.code === null ? `signal ${result.signal}` : `code ${result.code}`}.`);
  }
}

function pluralize(count, singular, plural) {
  return `${count} ${count === 1 ? singular : plural}`;
}
