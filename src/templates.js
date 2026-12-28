import { readFileSync } from "node:fs";
import path from "node:path";

import { createConfigForTemplate, enabledManagedSkills, normalizePath, resolveArtifactPath } from "./config.js";

export const managedBlockId = "artifact-paths";

export function defaultConfigJson(templateName = "standard", root = ".ai") {
  return `${JSON.stringify(createConfigForTemplate(templateName, root), null, 2)}\n`;
}

export function agentManagedBlock(root = ".ai") {
  const configReference = `\`${normalizePath(path.join(root, "config.json"))}\``;
  return [
    "## Atlas Artifact Paths",
    "",
    `${configReference} is the source of truth for AI artifact locations in this repository.`,
    "Start with the index in `paths.memory` (README.md). Read the entries and vocabulary (`paths.language`) relevant to the task. Check existing files if the index is incomplete.",
    "Use the linked check for the behavior you change, within the permissions for the task. Update it alongside intentional changes. Report unexpected differences before revising expectations.",
    "Check every original requirement against observed behavior, including a counterexample. State any unverified scope.",
    "Apply accepted amendments. If the request is missing, say so. A draft plan or passing test alone cannot establish what was requested.",
    "Before writing memory, vocabulary, skill outputs, or any plans, research, decisions, ADRs or results the config enables, resolve the destination through `artifactRoot`, `paths`, and `pathAliases`. A path set to `null` is disabled: do not create it.",
    `If an imported skill, template, or instruction mentions a different path, map it through ${configReference} before reading or writing files.`,
    `Do not create new documentation roots unless ${configReference} explicitly allows them.`,
    "",
    "## Atlas Documentation Rules",
    "",
    "Durable documentation records needs, decisions, and reasons, never individuals or internal process.",
    'Write "memory was needed to persist context across runs", not "<name> wanted memory".',
    "Keep personal names, private schedules, internal-only references, and absolute local paths out of workspace artifacts."
  ].join("\n");
}

export function defaultClaudeMd() {
  return "@AGENTS.md\n";
}

export function defaultLanguageMd() {
  return [
    "# Project Vocabulary",
    "",
    "Use this file to define canonical product and codebase terms for AI agents.",
    "",
    "## Terms",
    "",
    "| Term | Meaning | Avoid |",
    "| --- | --- | --- |",
    "| Atlas workspace | The repo-owned AI context directory scaffolded by Atlas (default `.ai/`) | \"the AI docs\" <!-- TODO: replace this example row with real project terms --> |"
  ].join("\n");
}

export function defaultMemoryReadme() {
  return [
    "# AI Memory",
    "",
    "Link to the decisions and checks a new contributor would otherwise miss.",
    "Keep one current entry per decision with its reason and a reference to the code or test.",
    "Keep task status in the issue tracker.",
    "",
    "Good entry: Retry a payment with the original request ID to prevent duplicate charges. See the payment retry test.",
    "Weak entry: We discussed payments."
  ].join("\n");
}

// Installation, drift diagnostics, baselines and context sizes share this manifest.
export const managedSkillFiles = [
  { skillName: "atlas-setup", fileName: "SKILL.md", code: "setup-skill", description: "setup skill" },
  { skillName: "atlas-setup", fileName: "customization.md", code: "customization-instructions", description: "setup customization instructions" },
  { skillName: "atlas-setup", fileName: "verification.md", code: "verification-instructions", description: "setup verification instructions" },
  { skillName: "atlas-review", fileName: "SKILL.md", code: "review-skill", description: "review skill" },
  { skillName: "atlas-compact", fileName: "SKILL.md", code: "compact-skill", description: "compact skill" },
  { skillName: "atlas-propose", fileName: "SKILL.md", code: "proposal-skill", description: "proposal skill" }
];

// The managed skill files a workspace installs, filtered by its managedSkills setting.
export function managedSkillFilesFor(config) {
  const enabled = new Set(enabledManagedSkills(config));
  return managedSkillFiles.filter(({ skillName }) => enabled.has(skillName));
}

// Packaged managed-skill file content as written to disk (trailing newline).
export function packagedSkillFileContent(skillName, fileName) {
  return `${readPackagedSkillFile(`${skillName}/${fileName}`)}\n`;
}

function readPackagedSkillFile(relativePath) {
  return readFileSync(new URL(`../skills/${relativePath}`, import.meta.url), "utf8").replace(/\n$/u, "");
}

export function setupSkillPath(config) {
  if (!enabledManagedSkills(config).includes("atlas-setup")) {
    return null;
  }
  return normalizePath(path.join(resolveArtifactPath(config, "skills"), "atlas-setup", "SKILL.md"));
}

export function setupHandoffPrompt(root = ".ai", config = createConfigForTemplate("standard", root)) {
  const skill = setupSkillPath(config);
  if (!skill) {
    return null;
  }
  return [
    `Read ${skill} and follow it to finish the Atlas setup on`,
    "this repository. Inspect the project and show how to verify one",
    "real workflow. Ask concrete missing-context questions only when",
    "the answer changes the work."
  ].join("\n");
}

export function initNextStepText(root = ".ai", prompt = setupHandoffPrompt(root)) {
  const normalizedRoot = normalizePath(root);
  const scaffoldPaths = [normalizedRoot, ".claude", ".agents", ".cursor", "AGENTS.md", "CLAUDE.md"];
  if (normalizedRoot !== ".ai") {
    scaffoldPaths.push(".atlas");
  }
  const handoff = prompt === null ? [] : [
    "Next step — paste this to your coding agent:",
    "",
    ...prompt.split("\n").map((line) => `  ${line}`),
    "",
    "Claude Code: run /atlas-setup (or /atlas:atlas-setup with the Atlas plugin)"
  ];
  return [
    ...handoff,
    "Repair drift later: atlas doctor --fix",
    `Commit the scaffold when ready: git add ${scaffoldPaths.join(" ")}`
  ].join("\n");
}
