# Atlas Customization

Use this file only after the user explicitly accepts the end-of-setup customization offer or asks for repository-specific Atlas customization.

## Purpose

Customization adapts the installed harness to the repository's working style after the CLI has created a valid deterministic baseline.

The CLI owns templates, paths, managed files, symlinks, and repair behavior. This workflow owns user preferences, team conventions, and project-specific agent guidance.

## Ground Rules

- Read the workspace config before proposing file changes: `.ai/config.json`, or the `<root>/config.json` found through the `.atlas` repo-root pointer.
- Preserve human-authored content outside managed blocks.
- Ask one focused question at a time.
- Prefer concrete choices with a recommended default.
- Do not invent product, ownership, deployment, or workflow facts.
- Do not create new artifact roots unless the user explicitly asks for them.
- Changing artifact paths only affects routing. Follow the setup skill’s approval and verification steps for any document moves.

## Interview Areas

Ask only for information that affects future agent behavior.

Good customization topics:

- artifact layout preferences, expressed through `artifactRoot` and `paths` in the config;
- agent surfaces: the config's `agentSurfaces` field — an array, subset of `["claude", "agents", "cursor"]`, default all — which `doctor` enforces;
- preferred agent strictness: lightweight, standard, or strict;
- project type: app, library, monorepo, agency/client project, or custom;
- safe commands and commands that require approval;
- branch, release, deployment, and QA expectations;
- domain vocabulary and avoided terminology;
- project-specific local skills the team wants agents to use.

## Template Awareness

Inspect `template` in the workspace config when present.

- `standard`: keep guidance general and concise.
- `library`: emphasize public API stability, examples, release notes, compatibility, and documentation.
- `app`: emphasize runtime behavior, environment variables, deployment, QA evidence, and product context.
- `monorepo`: emphasize package boundaries, workspace commands, shared contracts, and cross-package blast radius.
- `agency`: emphasize client context, handoff notes, decision history, vocabulary, and delivery constraints.
- `minimal`: reuse the project's planning and review process. Keep disabled paths disabled.

Templates are starting points. If the repository needs a different shape, ask before changing the config.

Only when requested, add `atlas-propose` to `managedSkills` for optional change proposals. Preserve the existing list. If the field is absent, keep the defaults (`atlas-setup`, `atlas-review`, `atlas-compact`) when adding it. Proposals work in chat even with `paths.plans` disabled.

## Update Targets

Use configured paths, not hardcoded locations.

- `AGENTS.md`: concise repo-level rules, commands, invariants, and safety boundaries.
- `LANGUAGE.md`: canonical project terms and avoided synonyms.
- `memory/product.md`: stable product, user, business, or client facts.
- `memory/architecture.md`: stable architecture facts, boundaries, and invariants.
- `memory/stack.md`: runtime, package manager, framework, test, and deployment facts.
- `memory/lessons.md`: only proven, non-obvious pitfalls.
- `skills/`: optional project-local skills requested by the user.

## Completion

1. Run `doctor` with the same CLI used for setup. Stop on manual conflicts.
2. For fixable findings, follow the setup skill’s preview and repair steps. If the preview fails, proposes a move or the worktree is dirty, report the pending repair. Never force it. Otherwise run `doctor --fix` within the approved scope.
3. Rerun `doctor` and verify each newly enabled skill exists under the configured `paths.skills`. If a skill is missing or a blocking finding remains, report setup as incomplete.
4. Summarize the choices and files changed.
