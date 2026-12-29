---
name: atlas-setup
description: Set up or refresh Atlas project context, record a decision, or teach a fresh agent how to verify a local workflow.
metadata:
  atlas-cli-version: "0.7.0-dev.0"
---

# Set up Atlas

## CLI version

Use only `@blazity-atlas/core@0.7.0-dev.0`. Run the project's local `atlas --version` (in Atlas Core, `node bin/atlas.js --version`). Require an exact match, including any prerelease suffix. Reuse the same executable throughout.

On mismatch, stop before writes. Show both versions. Offer to upgrade the CLI to this pin or downgrade this skill to the installed CLI’s release. Reverse the choices for a newer CLI. If the CLI is missing, offer to install the exact package above. Wait for approval.

Preserve local edits. Use the complete skill from the matching package or plugin, including its references. Explain any unavailable option. Never relabel a skill, force a repair or use the CLI to move documents. Reload the skill and verify the match before resuming.

## Scope

The CLI manages workspace structure. The agent learns how the project works. For a focused refresh, limit discovery and edits to the affected behavior.

## Phase 1. Deterministic Bootstrap

Run `doctor` from the repository root with the verified CLI.

- Before running `init` or `doctor --fix`, check for existing workflows such as Superpowers, project skills or an architecture decision record (ADR) index.
- Older CLIs can move documents. Before every `init` or `doctor --fix`, run `init --dry-run` with the same CLI, template and root. If the preview shows `Would move`, fails or is unavailable, stop before writing. Report the blocker. Use a compatible CLI only if the project permits it and repeat the preview. Even approved moves belong to the agent.
- Start in the Git repository root. For a new workspace run `init`. Choose `--template minimal` when the project already handles planning and review.
- Only fixable or manual findings block setup. Advisory findings do not count as unclean. For fixable drift, inspect the proposed repairs before using `doctor --fix`. Respect a dirty worktree refusal. Do not use `--force` automatically. Report manual conflicts before editing.
- Rerun `doctor` after repairs. If a repair changed this skill, re-read this skill file before continuing.

## Phase 2. Understand one task

Read `.ai/config.json`, or follow the `.atlas` pointer when it is absent. The workspace root may not be `.ai`. Resolve every destination through the config, including `artifactRoot`, `paths` and `pathAliases`. Leave disabled paths alone.

Start with the user's task or one representative behavior from the README. Follow it from a public entry point to the owning module, local setup and nearest test. Check commands against package scripts, CI and current code. Reuse existing instructions and engineering guides.

For an established project, consult bounded history only when it explains a constraint. Use a relevant subset of `git log --oneline -50`, legacy docs and accessible PR titles. Confirm any candidate lesson against the current project. Note explicitly what was skipped when it limits the result.

## Phase 3. Template Detect-and-Confirm

Do not ask the user to pick a template name from a list. The templates are standard, app, library, monorepo, agency and minimal. Preserve the existing choice unless the project needs different artifact routing. Minimal disables planning and review paths. Skip moves in that case.

### Optional workflow consolidation

If two workflows cover the same task, offer to replace the overlapping part with Atlas. Show which instructions would change and where future decisions or plans would live. Keep the existing workflow unless the user approves the switch.

For example, a project may use Superpowers for planning and keep numbered ADRs. If the team wants Atlas to handle planning, point new plans to the configured path. Link the existing ADR index and preserve decision history, identifiers and references. Keep unrelated skills. Avoid maintaining two copies of the same decision.

Use `pathAliases` to route new outputs. Read and update existing documents in place. Never use the CLI to move documents. If older skill folders coexist with Atlas skills, compare their contents before recommending a change.

When a move is useful, show concrete file moves with each source, destination and affected reference. Get explicit approval for that scope, including any template or alias changes. Reuse approval already given. Move only the approved files yourself. Stop on a destination conflict and preserve both versions. Update inbound links, verify the contents and references, then run `doctor`.

## Phase 4. Context Gap Interview

Build a missing-context list before asking anything. Inspect code, README, package metadata, existing docs, AGENTS.md, memory, vocabulary, decisions, and bounded history first. Reuse any answers already given during project setup. Ask only when the answer affects future agent behavior, a material constraint or the ability to verify a change. If nothing is missing, proceed without an interview.

Ask one focused question at a time. Explain the missing evidence and a recommended default if available. Let the user accept all recommended defaults together. Set a hard budget of 6 questions and record lower-priority unknowns only in the handoff.

Consider product purpose, target users and current direction only where they change the task. Check deploy/runtime expectations, architectural invariants, recurring pitfalls, safe commands, branch/release workflow, domain vocabulary and external systems when relevant.

## Phase 5. Preserve what changes a decision

Keep `AGENTS.md` short. Preserve human instructions and managed blocks. Point to existing sources. Use the README in the configured memory directory as an index, with a short reason to follow each link. Do not create empty topic files.

Persist answers only after deciding they are stable repository context. Prefer the project's existing location. The following destinations are relative to the configured paths.

- Product purpose, target users, current direction belong in `memory/product.md`.
- Deploy/runtime expectations, safe commands and branch/release workflow belong in `AGENTS.md` or `memory/stack.md`.
- Architectural invariants and dependencies on external systems belong in `memory/architecture.md`. Link an accepted decision in `decisions/adrs` when enabled.
- Domain vocabulary belongs in the configured language path. Replace sample terms with actual project terms.
- Record recurring pitfalls in `memory/lessons.md` only when a future change would benefit. Prefer an executable regression test when it fully captures the constraint.

Skip facts already clear from a linked source. Update an existing entry in place when a decision changes. Preserve unrelated cases. For a new constraint, state when it applies, why it matters and where to check it. Keep proposed behavior separate from accepted decisions. Routine changes need no memory entry, plan or review artifact.

Depersonalize everything durable. Describe the constraint and why it matters. Omit personal names, private schedules, internal-only references, and absolute local paths. Do not persist secrets, PII, task-only assumptions or chat history.

## Phase 6. Verify and hand over

For initial setup or a change to how the application is checked, read [verification.md](verification.md) beside this skill. Try one real workflow locally if permitted. Prefer a working test link. Create a project-specific skill only when replay requires more context. Keep blocked checks and failed behavior visible. Skip example flows in a fresh starter that will be removed during project setup.

Run `doctor` again. Leave setup pending if a fixable or manual finding remains. On a completed setup, make the final act setting `setupState` from `"scaffolded"` to `"configured"` in the discovered config. This records onboarding, not a product test result.

Report what changed, what ran, the observed result and remaining gaps. Offer a first-value proof in a fresh agent context using only the repository. Have it replay the check and cite evidence. Repeating the author's own summary does not count as proof.

## Refresh

Revisit only decisions and checks affected by the change. If a link moved, confirm the new target and rerun the check. If behavior conflicts with an accepted decision, report the discrepancy before changing either. Use the `atlas-review` skill only when appropriate and enabled. If the user asks for layout, surface or local skill customization, follow `customization.md`. Otherwise, do not read `customization.md`.
