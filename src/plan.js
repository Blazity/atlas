import { collectDoctorFindings, findingSeverity, loadConfig } from "./doctor.js";
import { pathExists } from "./repo.js";
import { setupHandoffPrompt, setupSkillPath } from "./templates.js";

export async function describeFinding(finding) {
  const action = finding.action;
  if (!action) {
    throw new Error(`describeFinding requires a fixable finding with an action: ${finding.code}`);
  }
  if (action.type === "mkdir") {
    return { verb: "Created", target: `${action.relativePath}/` };
  }
  if (action.type === "symlink") {
    return { verb: "Linked", target: `${action.relativePath} → ${action.target}` };
  }
  // write
  const existed = await pathExists(action.absolutePath);
  if (finding.code === "missing-managed-block" || finding.code === "stale-managed-block") {
    return { verb: existed ? "Updated" : "Created", target: `${action.relativePath} (managed block)` };
  }
  return { verb: existed ? "Updated" : "Created", target: action.relativePath };
}

export async function buildPlan(cwd, { templateName, root } = {}) {
  const requested = templateName ?? "standard";
  // Read config once for the effective template; collectDoctorFindings re-reads it internally.
  const loaded = await loadConfig(cwd, { templateName: requested, root });
  const effectiveTemplate = loaded.exists ? (loaded.config.template ?? "custom") : requested;

  const findings = await collectDoctorFindings(cwd, { templateName: requested, root });
  const conflicts = findings.filter((finding) => findingSeverity(finding) === "manual");
  const fixable = findings.filter((finding) => findingSeverity(finding) === "fixable");
  const advisories = findings.filter((finding) => findingSeverity(finding) === "advisory");
  const actions = await Promise.all(fixable.map(describeFinding));

  const notices = advisories.filter((f) => ["existing-skill-link", "skill-version-unknown", "skill-version-mismatch"].includes(f.code));
  const setupBlocked = notices.some((f) => f.file === setupSkillPath(loaded.config));
  const setupPrompt = conflicts.length || setupBlocked || loaded.config.setupState === "configured"
    ? null : setupHandoffPrompt(loaded.root, loaded.config);
  const showClaude = !conflicts.length && (loaded.config.agentSurfaces ?? ["claude"]).includes("claude")
    && !notices.some((f) => f.file === ".claude/skills");
  return { templateName: effectiveTemplate, root: loaded.root, setupPrompt, showClaude, notices, fixable, conflicts, advisories, actions };
}
