import { lstat, mkdir, readdir, readFile, readlink, stat } from "node:fs/promises";
import path from "node:path";

import { applyAction } from "./actions.js";
import {
  configPath,
  createConfigForTemplate,
  enabledManagedSkills,
  isPathEnabled,
  normalizePath,
  resolveArtifactPath,
  validateConfig
} from "./config.js";
import { brokenContextLinks } from "./context-links.js";
import { analyzeContextSizes, contextSizeFinding } from "./context-size.js";
import {
  baselineEntry,
  computeLockfileFiles,
  lockfileContent,
  lockfileRelativePath,
  managedFileRelativePath,
  readLockfile,
  sha256
} from "./lockfile.js";
import { skillVersion } from "./skill-frontmatter.js";
import { memoryEntries, memoryFindings } from "./memory.js";
import { applyManagedBlock, inspectManagedBlock, managedBlockBody } from "./managed-blocks.js";
import { fileExists, readTextIfExists, repoPath, writeText } from "./repo.js";
import { incompleteScanFinding, scanSecurityContext } from "./security-scan.js";
import { compareVersions, packageVersion, parseVersion } from "./version.js";
import {
  agentManagedBlock,
  defaultClaudeMd,
  defaultLanguageMd,
  defaultMemoryReadme,
  managedBlockId,
  managedSkillFilesFor,
  packagedSkillFileContent,
  setupSkillPath
} from "./templates.js";

const defaultRoot = ".ai";
const rootPointerFile = ".atlas";
const agentSurfaceLinks = {
  claude: ".claude/skills",
  agents: ".agents/skills",
  cursor: ".cursor/skills"
};
const gitkeepDirectoryKeys = ["plans", "research", "results", "adrs"];

export async function discoverWorkspaceRoot(repoRoot) {
  if (await fileExists(configPath(repoRoot))) {
    return { root: defaultRoot, source: "default" };
  }

  const pointer = await readTextIfExists(repoPath(repoRoot, rootPointerFile));
  if (pointer !== null) {
    return { root: normalizePath(pointer.split("\n")[0].trim()), source: "pointer" };
  }

  return { root: defaultRoot, source: "default" };
}

export async function loadConfig(repoRoot, options = {}) {
  const root = options.root ?? (await discoverWorkspaceRoot(repoRoot)).root;
  const filePath = configPath(repoRoot, root);
  if (!(await fileExists(filePath))) {
    return { config: createConfigForTemplate(options.templateName ?? "standard", root), exists: false, errors: [], root, fallback: true, fallbackReason: "missing" };
  }

  try {
    const config = JSON.parse(await readFile(filePath, "utf8"));
    const validation = validateConfig(config);
    return { config, exists: true, errors: validation.errors, root, fallback: false, fallbackReason: null };
  } catch (error) {
    return {
      config: createConfigForTemplate(options.templateName ?? "standard", root),
      exists: true,
      errors: [`config is not valid JSON: ${error.message}`],
      root,
      fallback: true,
      fallbackReason: "invalid-json"
    };
  }
}

export async function collectDoctorFindings(repoRoot, options = {}) {
  const findings = [];
  const discovered = await discoverWorkspaceRoot(repoRoot);
  const root = options.root ?? discovered.root;
  const rootIsFromPointer = options.root === undefined && discovered.source === "pointer";

  if (rootIsFromPointer && rootEscapesRepo(root)) {
    findings.push(manualFinding("broken-root-pointer", `${rootPointerFile} points to ${root}, which escapes the repository root`));
    return findings;
  }

  const loaded = await loadConfig(repoRoot, { ...options, root });
  const config = loaded.config;
  const configRelativePath = normalizePath(path.join(root, "config.json"));

  if (!loaded.exists) {
    if (rootIsFromPointer) {
      findings.push(manualFinding("broken-root-pointer", `${rootPointerFile} points to ${root}, but ${configRelativePath} is missing`));
      return findings;
    }
    // Record the choice in the initial config so later repairs respect it.
    for (const surface of [...config.agentSurfaces]) {
      const link = agentSurfaceLinks[surface];
      const absolute = repoPath(repoRoot, link);
      const target = await existingLink(absolute);
      if (target === null || target === undefined) continue;
      const expected = repoPath(repoRoot, resolveArtifactPath(config, "skills"));
      if (path.resolve(path.dirname(absolute), target) === path.resolve(expected)) continue;
      config.agentSurfaces = config.agentSurfaces.filter((name) => name !== surface);
      findings.push(advisoryFinding("existing-skill-link",
        `Keeping ${link} for project skills. To connect Atlas instead, review the target and opt into "${surface}" in agentSurfaces.`,
        { file: link }));
    }
    findings.push(fixableFinding("missing-config", `${configRelativePath} is missing`, await writeConfigAction(repoRoot, config, root)));
  }

  for (const error of loaded.errors) {
    findings.push(manualFinding("invalid-config", error));
  }

  if (loaded.errors.length > 0) {
    return findings;
  }

  if (loaded.exists) {
    addVersionStampFindings(config, findings);
  }

  const lockfile = await readLockfile(repoRoot, root);
  if (lockfile.error) {
    findings.push(manualFinding("invalid-lockfile", `${lockfileRelativePath(root)} is not valid JSON: ${lockfile.error}`));
  }

  await addRootPointerFindings(repoRoot, root, findings);
  await addRequiredArtifactFindings(repoRoot, config, findings);
  await addGitkeepFindings(repoRoot, config, findings);
  await addLegacySkillAdvisories(repoRoot, config, findings);
  await addMaintenanceSkillFindings(repoRoot, config, findings, { lockfile, resetSkills: Boolean(options.resetSkills), read: options.readManagedSkill ?? readFile });
  if (loaded.exists && !lockfile.exists && !findings.some((f) => f.severity === "manual")) {
    findings.push(fixableFinding("missing-lockfile", `${lockfileRelativePath(root)} is missing. It records managed skill baselines`, {
      type: "write",
      relativePath: lockfileRelativePath(root),
      absolutePath: repoPath(repoRoot, lockfileRelativePath(root)),
      content: lockfileContent(packageVersion, await computeLockfileFiles(repoRoot, config, lockfile))
    }));
  }

  const scan = options.securityScanner ?? scanSecurityContext;
  try {
    const managedSkillDriftFindings = findings.filter((finding) => finding.code === "customized-skill" && !finding.adopted);
    const advisories = await scan(repoRoot, config, { managedSkillDriftFindings });
    for (const advisory of advisories) findings.push(advisory);
  } catch {
    findings.push(incompleteScanFinding());
  }
  await addManagedFileFindings(repoRoot, root, config, findings);
  await addSkillLinkFindings(repoRoot, config, findings, loaded.exists && lockfile.exists);
  await addPlaceholderFindings(repoRoot, config, findings);
  await addSemanticHealthFindings(repoRoot, config, findings);
  await addContextFindings(repoRoot, config, findings, options.diagnostics);

  return findings;
}

export async function applyFixes(findings) {
  for (const finding of findings) {
    if (finding.fixable && finding.action) {
      await applyAction(finding.action);
    }
  }
}

// Stamp maintenance and lockfile baselines run after every successful mutation
// (init and doctor --fix), so the workspace always records which package
// version last wrote it and which managed-file contents it installed.
export async function finalizeWorkspaceMetadata(repoRoot) {
  const changes = [];
  const loaded = await loadConfig(repoRoot);
  if (!loaded.exists || loaded.errors.length > 0) {
    return changes;
  }

  if (loaded.config.atlasVersion !== packageVersion) {
    const { schemaVersion, atlasVersion, ...rest } = loaded.config;
    const next = { schemaVersion, atlasVersion: packageVersion, ...rest };
    changes.push({ verb: "Updated", target: normalizePath(path.join(loaded.root, "config.json")) });
    await writeText(configPath(repoRoot, loaded.root), `${JSON.stringify(next, null, 2)}\n`);
  }

  const previous = await readLockfile(repoRoot, loaded.root);
  if (previous.error) {
    return changes;
  }
  const files = await computeLockfileFiles(repoRoot, loaded.config, previous);
  const content = lockfileContent(packageVersion, files);
  const absolutePath = repoPath(repoRoot, lockfileRelativePath(loaded.root));
  if ((await readTextIfExists(absolutePath)) !== content) {
    await writeText(absolutePath, content);
    changes.push({ verb: previous.exists ? "Updated" : "Created", target: lockfileRelativePath(loaded.root) });
  }
  return changes;
}

// Records the current content of every managed skill file as its baseline, so
// deliberate customizations stop reporting as customized-skill advisories.
export async function adoptSkills(repoRoot) {
  const loaded = await loadConfig(repoRoot);
  // An unreadable config falls back to template defaults, which would compute
  // baselines against the wrong root — refuse instead of guessing.
  if (!loaded.exists || loaded.errors.length > 0) {
    return null;
  }
  const adopted = [];
  const files = {};

  for (const { skillName, fileName } of managedSkillFilesFor(loaded.config)) {
    const relativePath = managedFileRelativePath(loaded.config, skillName, fileName);
    let current;
    try {
      current = await readFile(repoPath(repoRoot, relativePath), "utf8");
    } catch (error) {
      if (error.code === "ENOENT") continue;
      return null;
    }
    const packaged = packagedSkillFileContent(skillName, fileName);
    files[relativePath] = { sha256: sha256(current), packaged: sha256(packaged) };
    if (current !== packaged) {
      adopted.push(relativePath);
    }
  }

  const absolutePath = repoPath(repoRoot, lockfileRelativePath(loaded.root));
  await writeText(absolutePath, lockfileContent(packageVersion, files));
  return adopted;
}

function addVersionStampFindings(config, findings) {
  const stamp = config.atlasVersion;
  if (stamp === undefined || !parseVersion(stamp)) {
    return;
  }

  const comparison = compareVersions(packageVersion, stamp);
  if (comparison > 0) {
    findings.push(advisoryFinding(
      "atlas-version-behind",
      `workspace was last written by Atlas ${stamp}; running ${packageVersion} — run atlas doctor --fix to update managed files and the stamp`
    ));
  } else if (comparison < 0) {
    findings.push(manualFinding(
      "atlas-version-ahead",
      `workspace was written by Atlas ${stamp}, newer than the running CLI ${packageVersion} — upgrade the CLI; fixing with an older version would revert newer managed content (--force overrides)`
    ));
  }
}

export function findingSeverity(finding) {
  return finding.severity ?? (finding.fixable ? "fixable" : "manual");
}

export function classifyFindings(findings) {
  if (findings.some((finding) => findingSeverity(finding) === "manual")) {
    return "manual";
  }
  if (findings.some((finding) => findingSeverity(finding) === "fixable")) {
    return "fixable";
  }
  return "clean";
}

async function addRootPointerFindings(repoRoot, root, findings) {
  if (normalizePath(root) === defaultRoot) {
    return;
  }

  const absolutePath = repoPath(repoRoot, rootPointerFile);
  const expectedContent = `${normalizePath(root)}\n`;
  const currentContent = await readTextIfExists(absolutePath);
  if (currentContent === expectedContent) {
    return;
  }

  const code = currentContent === null ? "missing-root-pointer" : "wrong-root-pointer";
  const message = currentContent === null
    ? `${rootPointerFile} root pointer is missing`
    : `${rootPointerFile} points to ${currentContent.split("\n")[0].trim()}, expected ${normalizePath(root)}`;
  findings.push(fixableFinding(code, message, {
    type: "write",
    relativePath: rootPointerFile,
    absolutePath,
    content: expectedContent
  }));
}

async function addRequiredArtifactFindings(repoRoot, config, findings) {
  const directoryKeys = ["memory", "plans", "research", "decisions", "adrs", "results", "skills"]
    .filter((key) => isPathEnabled(config, key));
  for (const key of directoryKeys) {
    const relativePath = resolveArtifactPath(config, key);
    const absolutePath = repoPath(repoRoot, relativePath);
    const kind = await getPathKind(absolutePath);
    if (kind === "missing") {
      findings.push(fixableFinding("missing-directory", `${relativePath} is missing`, {
        type: "mkdir",
        relativePath,
        absolutePath
      }));
    } else if (kind !== "directory") {
      findings.push(manualFinding("directory-collision", `${relativePath} exists but is not a directory`));
    }
  }

  const languagePath = resolveArtifactPath(config, "language");
  const languageKind = await getPathKind(repoPath(repoRoot, languagePath));
  if (languageKind === "missing") {
    findings.push(fixableFinding("missing-language", `${languagePath} is missing`, {
      type: "write",
      relativePath: languagePath,
      absolutePath: repoPath(repoRoot, languagePath),
      content: `${defaultLanguageMd()}\n`
    }));
  } else if (languageKind !== "file") {
    findings.push(manualFinding("file-collision", `${languagePath} exists but is not a file`));
  }

  const memoryReadme = path.join(resolveArtifactPath(config, "memory"), "README.md");
  const memoryReadmeKind = await getPathKind(repoPath(repoRoot, memoryReadme));
  if (memoryReadmeKind === "missing") {
    findings.push(fixableFinding("missing-memory-readme", `${memoryReadme} is missing`, {
      type: "write",
      relativePath: memoryReadme,
      absolutePath: repoPath(repoRoot, memoryReadme),
      content: `${defaultMemoryReadme()}\n`
    }));
  } else if (memoryReadmeKind !== "file") {
    findings.push(manualFinding("file-collision", `${memoryReadme} exists but is not a file`));
  }
}

async function addGitkeepFindings(repoRoot, config, findings) {
  for (const key of gitkeepDirectoryKeys.filter((candidate) => isPathEnabled(config, candidate))) {
    const relativePath = resolveArtifactPath(config, key);
    const absolutePath = repoPath(repoRoot, relativePath);
    const kind = await getPathKind(absolutePath);
    if (kind !== "missing" && kind !== "directory") {
      continue;
    }
    if (kind === "directory" && (await readdir(absolutePath)).length > 0) {
      continue;
    }

    const gitkeepPath = normalizePath(path.join(relativePath, ".gitkeep"));
    findings.push(fixableFinding("missing-gitkeep", `${gitkeepPath} is missing`, {
      type: "write",
      relativePath: gitkeepPath,
      absolutePath: repoPath(repoRoot, gitkeepPath),
      content: ""
    }));
  }
}

// Short skill names may also belong to a project or another plugin.
async function addLegacySkillAdvisories(repoRoot, config, findings) {
  const root = resolveArtifactPath(config, "skills");
  const enabled = enabledManagedSkills(config);
  for (const name of ["setup", "review"]) {
    if (!enabled.includes(`atlas-${name}`)) continue;
    const legacy = normalizePath(path.join(root, name));
    const current = normalizePath(path.join(root, `atlas-${name}`));
    const files = name === "setup" ? ["SKILL.md", "customization.md"] : ["SKILL.md"];
    for (const file of files) {
      if ((await getPathKind(repoPath(repoRoot, path.join(legacy, file)))) !== "file") continue;
      findings.push(advisoryFinding(
        "legacy-skill-directory",
        `${legacy} may overlap with ${current}. Compare their instructions before consolidating them.`
      ));
      break;
    }
  }
}

async function addMaintenanceSkillFindings(repoRoot, config, findings, driftOptions) {
  // An entry point and its references must come from a compatible release.
  const checks = managedSkillFilesFor(config);
  const held = new Set();
  for (const check of checks.filter((item) => item.fileName === "SKILL.md")) {
    const entryFindings = [];
    await addManagedSkillFileFinding(repoRoot, config, entryFindings, { ...driftOptions, ...check });
    findings.push(...entryFindings);
    if (entryFindings.some((f) => f.code.startsWith("skill-version-") || f.severity === "manual")) {
      held.add(check.skillName);
    }
  }
  for (const check of checks) {
    if (check.fileName === "SKILL.md" || held.has(check.skillName)) continue;
    await addManagedSkillFileFinding(repoRoot, config, findings, { ...driftOptions, ...check });
  }
}

async function addManagedSkillFileFinding(repoRoot, config, findings, options) {
  const relativePath = managedFileRelativePath(config, options.skillName, options.fileName);
  const absolutePath = repoPath(repoRoot, relativePath);
  const expectedContent = packagedSkillFileContent(options.skillName, options.fileName);
  let info;
  try {
    info = await stat(absolutePath);
  } catch (error) {
    if (error.code !== "ENOENT") {
      findings.push(manualFinding("unreadable-managed-skill", `Cannot inspect ${relativePath}. Restore access before repairing skills.`));
      return;
    }
  }

  if (!info) {
    findings.push(fixableFinding(`missing-${options.code}`, `${relativePath} is missing`, {
      type: "write",
      relativePath,
      absolutePath,
      content: expectedContent
    }));
    return;
  }

  if (!info.isFile()) {
    findings.push(manualFinding("file-collision", `${relativePath} exists but is not a file`));
    return;
  }

  let currentContent;
  try {
    currentContent = await options.read(absolutePath, "utf8");
  } catch {
    findings.push(manualFinding("unreadable-managed-skill", `Cannot read ${relativePath}. Restore access before repairing skills.`));
    return;
  }
  if (currentContent === expectedContent) {
    return;
  }

  // Three-way compare (ADR-0004). A baseline whose sha256 equals its packaged
  // hash means the file was pristine when recorded, so a difference from the
  // running package is plain staleness and overwriting is safe. An adopted
  // baseline (hashes differ) protects the customization until the packaged
  // copy changes again. Anything else is an unrecorded local edit.
  const staleFinding = () => fixableFinding(`stale-${options.code}`, `${relativePath} differs from the managed Atlas ${options.description} version`, {
    type: "write",
    relativePath,
    absolutePath,
    content: expectedContent
  });

  if (options.resetSkills) {
    findings.push(staleFinding());
    return;
  }

  const baseline = baselineEntry(options.lockfile, relativePath);
  const matches = baseline && sha256(currentContent) === baseline.sha256;
  if (matches && baseline.sha256 === baseline.packaged) {
    findings.push(staleFinding());
    return;
  }

  if (options.fileName === "SKILL.md") {
    const pin = skillVersion(currentContent);
    if (pin !== packageVersion) {
      const diagnosis = pin ? `requires Atlas ${pin}` : "has no verifiable CLI pin";
      const choice = pin ? `use CLI ${pin}` : "identify the original release";
      findings.push(advisoryFinding(
        pin ? "skill-version-mismatch" : "skill-version-unknown",
        `${relativePath} ${diagnosis}. Before use, confirm whether to ${choice} or reconcile the complete skill with CLI ${packageVersion}. Preserve local edits and never move documents automatically.`,
        { file: relativePath }
      ));
    }
  }

  if (matches) {
    if (sha256(expectedContent) === baseline.packaged) {
      // Adopted customization, packaged copy unchanged since adoption.
      return;
    }
    findings.push(advisoryFinding(
      "customized-skill",
      `${relativePath} is an adopted customization, but the packaged ${options.description} changed since adoption. Review the update, then re-run atlas doctor --adopt-skills (or overwrite with atlas doctor --fix --reset-skills)`,
      { file: relativePath, adopted: true }
    ));
    return;
  }

  findings.push(advisoryFinding(
    "customized-skill",
    `${relativePath} differs from both the packaged ${options.description} and its recorded baseline. Keep it with atlas doctor --adopt-skills, or overwrite it with atlas doctor --fix --reset-skills`,
    { file: relativePath }
  ));
}

async function addManagedFileFindings(repoRoot, root, config, findings) {
  const agentsPath = repoPath(repoRoot, "AGENTS.md");
  const currentAgents = await readTextIfExists(agentsPath);
  if (currentAgents !== null) {
    const managedState = inspectManagedBlock(currentAgents, managedBlockId);
    if (managedState.state === "malformed") {
      findings.push(manualFinding("managed-block-conflict", "AGENTS.md managed block is malformed"));
      return;
    }
    if (managedState.state === "duplicate") {
      findings.push(manualFinding("managed-block-conflict", "AGENTS.md managed block is duplicated"));
      return;
    }
  }

  const block = agentManagedBlock(root, config);
  const nextAgents = applyManagedBlock(currentAgents ?? "# Project AI Instructions\n", managedBlockId, block);

  // Compare block bodies, so a block reformatted only by blank lines around its
  // markers (older Atlas output, or a Markdown formatter) does not count as stale.
  const bodyMatches = currentAgents !== null
    && managedBlockBody(currentAgents, managedBlockId) === block.trim();
  if (!bodyMatches && currentAgents !== nextAgents) {
    const blockExists = currentAgents !== null && inspectManagedBlock(currentAgents, managedBlockId).state === "present";
    const code = blockExists ? "stale-managed-block" : "missing-managed-block";
    const message = blockExists
      ? "AGENTS.md managed artifact-path block differs from the current Atlas version"
      : "AGENTS.md is missing the Atlas managed artifact-path block";
    findings.push(fixableFinding(code, message, {
      type: "write",
      relativePath: "AGENTS.md",
      absolutePath: agentsPath,
      content: nextAgents
    }));
  }

  const claudePath = repoPath(repoRoot, "CLAUDE.md");
  const currentClaude = await readTextIfExists(claudePath);
  if (currentClaude === null) {
    findings.push(fixableFinding("missing-claude-shim", "CLAUDE.md is missing", {
      type: "write",
      relativePath: "CLAUDE.md",
      absolutePath: claudePath,
      content: defaultClaudeMd()
    }));
  } else if (!currentClaude.includes("@AGENTS.md")) {
    findings.push(manualFinding("claude-shim-conflict", "CLAUDE.md exists but does not import @AGENTS.md"));
  }

}

// Inspect the link itself, including dangling links.
async function existingLink(file) {
  try {
    return (await lstat(file)).isSymbolicLink() ? await readlink(file) : null;
  } catch (error) {
    if (error.code === "ENOENT") return undefined;
    throw error;
  }
}

async function addSkillLinkFindings(repoRoot, config, findings, installed) {
  const skillsPath = repoPath(repoRoot, resolveArtifactPath(config, "skills"));
  const surfaces = config.agentSurfaces ?? Object.keys(agentSurfaceLinks);
  for (const surface of surfaces) {
    const relativePath = agentSurfaceLinks[surface];
    const absolutePath = repoPath(repoRoot, relativePath);
    const target = normalizePath(path.relative(path.dirname(absolutePath), skillsPath));
    const currentTarget = await existingLink(absolutePath);
    if (currentTarget === undefined) {
      findings.push(fixableFinding("missing-skill-link", `${relativePath} is missing`, {
        type: "symlink", relativePath, absolutePath, target
      }));
      continue;
    }
    if (currentTarget !== null && path.resolve(path.dirname(absolutePath), currentTarget) === path.resolve(skillsPath)) continue;
    if (currentTarget === null || !installed) {
      findings.push(manualFinding("skill-link-collision",
        `${relativePath} is already in use. Review its skills alongside ${resolveArtifactPath(config, "skills")}/ with the setup agent. Keep it by excluding "${surface}" from agentSurfaces, or connect Atlas with approval before running atlas doctor --fix.`));
      continue;
    }
    const code = await fileExists(absolutePath) ? "wrong-skill-link-target" : "broken-skill-link";
    findings.push(fixableFinding(code, `${relativePath} points to ${currentTarget}, expected ${target}`, {
      type: "symlink", relativePath, absolutePath, target, previousTarget: currentTarget
    }));
  }
}

async function addPlaceholderFindings(repoRoot, config, findings) {
  for (const relativePath of ["AGENTS.md", resolveArtifactPath(config, "language")]) {
    const content = await readTextIfExists(repoPath(repoRoot, relativePath));
    if (content && (content.includes("{{") || content.includes("<!-- TODO"))) {
      findings.push(advisoryFinding("unresolved-placeholder", `${relativePath} still contains scaffold placeholders`));
    }
  }
}

async function addSemanticHealthFindings(repoRoot, config, findings) {
  for (const { source, line, target } of await brokenContextLinks(repoRoot, config)) {
    findings.push(advisoryFinding(
      "broken-context-link",
      `${source}:${line} links to missing ${target}. Verify the current location and update the link.`
    ));
  }

  if (config.setupState === "scaffolded") {
    const skill = setupSkillPath(config);
    if (skill && findings.some((f) => f.file === skill && f.code.startsWith("skill-version-"))) {
      findings.push(advisoryFinding("setup-pending", "Reconcile the setup skill version before continuing."));
    } else {
      const guidance = skill
        ? `Read ${skill} and follow it to finish setup.`
        : "Review the project instructions and memory before marking setup as configured.";
      findings.push(advisoryFinding("setup-pending", `Atlas setup has not been completed. ${guidance}`));
    }
  }

  const languagePath = resolveArtifactPath(config, "language");
  const languageContent = await readTextIfExists(repoPath(repoRoot, languagePath));
  if (languageContent !== null && countVocabularyDataRows(languageContent) === 0) {
    findings.push(advisoryFinding("empty-language", `${languagePath} has no vocabulary entries yet`));
  }
}

async function addContextFindings(repoRoot, config, findings, diagnostics) {
  const index = normalizePath(path.join(resolveArtifactPath(config, "memory"), "README.md"));
  let hasContent = false;
  let unreadable = false;
  const entries = [];
  const report = await analyzeContextSizes(repoRoot, config, {
    onMemoryFile(file, content) {
      if (content === null) {
        unreadable = true;
        findings.push(advisoryFinding("unreadable-memory", `Could not read memory file ${file}.`));
      } else {
        const text = content.trim();
        if (text && (file !== index || text !== defaultMemoryReadme().trim())) hasContent = true;
        for (const entry of memoryEntries(file, content)) entries.push(entry);
      }
    }
  });
  if (!hasContent && !unreadable && !findings.some((f) => f.action?.relativePath === index)) {
    findings.push(advisoryFinding("empty-memory", `${index} has no project content yet.`));
  }
  if (findings.some((f) => f.file === report.compactSkillPath && f.code.startsWith("skill-version-"))) {
    report.compactSkillPath = null;
  }
  findings.push(...await memoryFindings(repoRoot, entries));
  if (diagnostics) {
    diagnostics.contextSizeReport = report;
  }

  const finding = contextSizeFinding(report);
  if (finding) {
    findings.push(finding);
  }
}

function countVocabularyDataRows(content) {
  const lines = content.split("\n").map((line) => line.trim());
  const separatorIndex = lines.findIndex((line) => /^\|(\s*:?-{3,}:?\s*\|)+$/.test(line));
  if (separatorIndex === -1) {
    return 0;
  }
  return lines.slice(separatorIndex + 1).filter((line) => line.startsWith("|")).length;
}

function rootEscapesRepo(root) {
  if (path.isAbsolute(root)) {
    return true;
  }
  const normalized = path.posix.normalize(normalizePath(root));
  return normalized === ".." || normalized.startsWith("../");
}

async function writeConfigAction(repoRoot, config, root) {
  // Avoid redirecting new work away from an existing documentation directory.
  const pathAliases = {};
  const workspace = path.resolve(repoRoot, root);
  for (const [alias, destination] of Object.entries(config.pathAliases)) {
    const source = path.resolve(repoRoot, alias);
    if (source === workspace || source.startsWith(workspace + path.sep) || workspace.startsWith(source + path.sep)) continue;
    try {
      await lstat(source);
    } catch (error) {
      if (error.code === "ENOENT") pathAliases[alias] = destination;
    }
  }

  return {
    type: "write",
    relativePath: normalizePath(path.join(root, "config.json")),
    absolutePath: configPath(repoRoot, root),
    content: `${JSON.stringify({ ...config, pathAliases }, null, 2)}\n`
  };
}

function fixableFinding(code, message, action) {
  return { code, message, severity: "fixable", fixable: true, action };
}

function manualFinding(code, message) {
  return { code, message, severity: "manual", fixable: false };
}

function advisoryFinding(code, message, metadata = {}) {
  return { code, message, ...metadata, severity: "advisory", fixable: false };
}

async function getPathKind(absolutePath) {
  try {
    const stats = await stat(absolutePath);
    if (stats.isDirectory()) {
      return "directory";
    }
    if (stats.isFile()) {
      return "file";
    }
    return "other";
  } catch {
    return "missing";
  }
}

export async function ensureEmptyDirectory(pathToCreate) {
  await mkdir(pathToCreate, { recursive: true });
}
