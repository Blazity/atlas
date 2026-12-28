import path from "node:path";

import { packageVersion, parseVersion } from "./version.js";

const requiredPaths = ["language", "memory", "skills"];
// Planning and review artifact directories. A workspace can disable any of them
// by setting its path to null; doctor then neither requires nor creates it.
export const optionalArtifactPaths = ["plans", "research", "decisions", "adrs", "results"];
const defaultManagedSkills = ["atlas-setup", "atlas-review", "atlas-compact"];
export const managedSkillNames = [...defaultManagedSkills, "atlas-propose"];
const setupStates = ["scaffolded", "configured"];
const agentSurfaceNames = ["claude", "agents", "cursor"];
const basePathAliases = {
  "docs/plans": "plans",
  "docs/adrs": "decisions/adrs",
  "docs/specs": "research"
};
const templateDefinitions = {
  standard: {
    pathAliases: {}
  },
  library: {
    pathAliases: {
      "docs/api": "research",
      "docs/releases": "decisions",
      "docs/changelog": "results"
    }
  },
  app: {
    pathAliases: {
      "docs/qa": "results",
      "docs/runbooks": "decisions",
      "docs/product": "research"
    }
  },
  monorepo: {
    pathAliases: {
      "docs/packages": "research",
      "docs/apps": "research",
      "docs/workspaces": "decisions"
    }
  },
  agency: {
    pathAliases: {
      "docs/client": "research",
      "docs/handoff": "results",
      "docs/decisions": "decisions"
    }
  },
  // Memory, vocabulary and the setup and compact skills only: no planning or
  // review directories and no atlas-review process gate.
  minimal: {
    pathAliases: {},
    includeBasePathAliases: false,
    disabledPaths: [...optionalArtifactPaths],
    managedSkills: ["atlas-setup", "atlas-compact"]
  }
};

export function createDefaultConfig() {
  return createConfigForTemplate("standard");
}

export function createConfigForTemplate(templateName = "standard", root = ".ai") {
  const template = getTemplateDefinition(templateName);
  const disabledPaths = new Set(template.disabledPaths ?? []);
  const defaultPaths = {
    language: "LANGUAGE.md",
    memory: "memory",
    plans: "plans",
    research: "research",
    decisions: "decisions",
    adrs: "decisions/adrs",
    results: "results",
    skills: "skills"
  };

  const config = {
    schemaVersion: 1,
    atlasVersion: packageVersion,
    template: template.name,
    setupState: "scaffolded",
    artifactRoot: root,
    agentSurfaces: [...agentSurfaceNames],
    paths: Object.fromEntries(Object.entries(defaultPaths).map(([key, value]) => [key, disabledPaths.has(key) ? null : value])),
    pathAliases: {
      ...(template.includeBasePathAliases === false ? {} : basePathAliases),
      ...template.pathAliases
    }
  };
  if (template.managedSkills) {
    config.managedSkills = [...template.managedSkills];
  }
  return config;
}

// A path key is enabled unless the workspace config sets it to null.
export function isPathEnabled(config, key) {
  return typeof config.paths?.[key] === "string";
}

// Adding an optional skill must not change existing workspaces on upgrade.
export function enabledManagedSkills(config) {
  return Array.isArray(config.managedSkills) ? [...config.managedSkills] : [...defaultManagedSkills];
}

export function getTemplateNames() {
  return Object.keys(templateDefinitions);
}

export function getTemplateDefinition(templateName) {
  const template = templateDefinitions[templateName];
  if (!template) {
    throw new Error(`Unknown Atlas template: ${templateName}`);
  }
  return { name: templateName, ...template };
}

export function validateConfig(config) {
  const errors = [];

  if (!config || typeof config !== "object" || Array.isArray(config)) {
    return { valid: false, errors: ["config must be an object"] };
  }

  if (config.schemaVersion !== 1) {
    errors.push("schemaVersion must be 1");
  }

  if (config.atlasVersion !== undefined && !parseVersion(config.atlasVersion)) {
    errors.push("atlasVersion must be a semver version string (X.Y.Z)");
  }

  if (config.template !== undefined && !getTemplateNames().includes(config.template)) {
    errors.push(`template must be one of: ${getTemplateNames().join(", ")}`);
  }

  if (config.setupState !== undefined && !setupStates.includes(config.setupState)) {
    errors.push(`setupState must be one of: ${setupStates.join(", ")}`);
  }

  if (config.agentSurfaces !== undefined) {
    if (!Array.isArray(config.agentSurfaces)) {
      errors.push(`agentSurfaces must be an array drawn from: ${agentSurfaceNames.join(", ")}`);
    } else {
      for (const surface of config.agentSurfaces) {
        if (!agentSurfaceNames.includes(surface)) {
          errors.push(`agentSurfaces must only contain: ${agentSurfaceNames.join(", ")}`);
          break;
        }
      }
    }
  }

  if (typeof config.artifactRoot !== "string" || config.artifactRoot.trim() === "") {
    errors.push("artifactRoot must be a non-empty string");
  } else if (!path.isAbsolute(config.artifactRoot) && pathEscapesRoot(config.artifactRoot)) {
    errors.push("artifactRoot must not escape the repository root");
  }

  if (!config.paths || typeof config.paths !== "object" || Array.isArray(config.paths)) {
    errors.push("paths must be an object");
  } else {
    for (const key of [...requiredPaths, ...optionalArtifactPaths]) {
      const value = config.paths[key];
      if (value === null && optionalArtifactPaths.includes(key)) {
        continue;
      }
      if (typeof value !== "string" || value.trim() === "") {
        errors.push(optionalArtifactPaths.includes(key)
          ? `paths.${key} must be a non-empty string, or null to disable it`
          : `paths.${key} must be a non-empty string`);
      } else if (!path.isAbsolute(value) && pathEscapesRoot(value)) {
        errors.push(`paths.${key} must not escape artifactRoot`);
      }
    }
  }

  if (config.managedSkills !== undefined) {
    if (!Array.isArray(config.managedSkills)) {
      errors.push(`managedSkills must be an array drawn from: ${managedSkillNames.join(", ")}`);
    } else if (config.managedSkills.some((skill) => !managedSkillNames.includes(skill))) {
      errors.push(`managedSkills must only contain: ${managedSkillNames.join(", ")}`);
    } else if (new Set(config.managedSkills).size !== config.managedSkills.length) {
      errors.push("managedSkills must not repeat a skill");
    }
  }

  if (!config.pathAliases || typeof config.pathAliases !== "object" || Array.isArray(config.pathAliases)) {
    errors.push("pathAliases must be an object");
  } else {
    for (const [alias, target] of Object.entries(config.pathAliases)) {
      if (typeof target !== "string" || target.trim() === "") {
        errors.push(`pathAliases.${alias} must be a non-empty string`);
      }
      if (path.isAbsolute(alias)) {
        errors.push(`pathAliases.${alias} must be relative to the repository root`);
      }
      if (typeof alias === "string" && pathEscapesRoot(alias)) {
        errors.push(`pathAliases.${alias} must not escape the repository root`);
      }
      if (typeof target === "string" && !path.isAbsolute(target) && pathEscapesRoot(target)) {
        errors.push(`pathAliases.${alias} must not escape artifactRoot`);
      }
      if (optionalArtifactPaths.includes(target) && config.paths?.[target] === null) {
        errors.push(`pathAliases.${alias} points to paths.${target}, which is disabled`);
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

export function workspaceRootError(value) {
  if (typeof value !== "string" || value.trim() === "") {
    return "must not be empty";
  }
  const trimmed = value.trim();
  if (path.isAbsolute(trimmed)) {
    return "must be a repo-relative path, not absolute";
  }
  if (pathEscapesRoot(trimmed)) {
    return "must not escape the repository root";
  }
  return null;
}

export function resolveArtifactPath(config, keyOrRelativePath) {
  if (config.paths?.[keyOrRelativePath] === null) {
    throw new Error(`paths.${keyOrRelativePath} is disabled in the workspace config`);
  }
  const configuredValue = config.paths?.[keyOrRelativePath] ?? keyOrRelativePath;
  if (path.isAbsolute(configuredValue)) {
    return normalizePath(configuredValue);
  }

  const root = config.artifactRoot;
  if (path.isAbsolute(root)) {
    return normalizePath(path.join(root, configuredValue));
  }

  return normalizePath(path.join(root, configuredValue));
}

export function resolveAliasDestination(config, candidatePath) {
  const normalizedCandidate = normalizePath(candidatePath);
  const matchingAlias = Object.keys(config.pathAliases)
    .map(normalizePath)
    .sort((left, right) => right.length - left.length)
    .find((alias) => normalizedCandidate === alias || normalizedCandidate.startsWith(`${alias}/`));

  if (!matchingAlias) {
    return null;
  }

  const originalAlias = Object.keys(config.pathAliases).find((alias) => normalizePath(alias) === matchingAlias);
  const target = config.pathAliases[originalAlias];
  const suffix = normalizedCandidate.slice(matchingAlias.length).replace(/^\//, "");
  return normalizePath(path.join(resolveArtifactPath(config, target), suffix));
}

export function normalizePath(value) {
  return value.replaceAll(path.sep, "/").replace(/\/+$/u, "") || ".";
}

export function configPath(repoRoot, root = ".ai") {
  return path.join(repoRoot, root, "config.json");
}

function pathEscapesRoot(value) {
  const normalized = path.posix.normalize(normalizePath(value));
  return normalized === ".." || normalized.startsWith("../");
}
