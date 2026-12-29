import { readFileSync } from "node:fs";
import path from "node:path";

import { createConfigForTemplate, enabledManagedSkills, normalizePath, resolveArtifactPath } from "./config.js";

export const managedBlockId = "artifact-paths";

function projectLink(label, target) {
  if (path.isAbsolute(target)) return label;
  const href = normalizePath(target).split("/").map((part) =>
    encodeURIComponent(part).replaceAll("(", "%28").replaceAll(")", "%29")
  ).join("/");
  return `[${label}](${href})`;
}

export function agentManagedBlock(root = ".ai", config = createConfigForTemplate("standard", root)) {
  const index = projectLink("memory index", path.join(resolveArtifactPath(config, "memory"), "README.md"));
  const language = projectLink("vocabulary", resolveArtifactPath(config, "language"));
  const settings = projectLink("workspace config", path.join(root, "config.json"));
  return [
    "## Project context",
    "",
    `When a project decision affects the task, follow its entry in the ${index}. Consult the ${language} when a term matters.`,
    "",
    "For behavior changes, run the relevant existing check within the task's permissions. Apply accepted amendments. Check every original requirement against observed behavior, including a counterexample. State any unverified scope. Report missing requirements or conflicts before changing expectations.",
    "",
    `Use the ${settings} to route new records through enabled paths and aliases. Leave disabled paths unused. Edit existing records in place. Move documents only with explicit approval.`,
    "",
    "Record each decision once, with its reason and source. Omit personal details, private discussions and absolute local paths."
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

export function initNextStepText(root = ".ai", prompt = setupHandoffPrompt(root), showClaude = true) {
  const handoff = prompt === null ? [] : [
    "Next step: paste this to your coding agent:",
    "",
    ...prompt.split("\n").map((line) => `  ${line}`),
    "",
    ...(showClaude ? ["Claude Code: run /atlas-setup (or /atlas:atlas-setup with the Atlas plugin)"] : [])
  ];
  return [...handoff, "Repair drift later: atlas doctor --fix"].join("\n");
}
