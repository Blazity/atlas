# Atlas Core — Project AI Instructions

Atlas Core is the installable layer of Blazity's Atlas standard for AI-assisted engineering: the `atlas init` / `atlas doctor` CLI, the managed setup and review skills, and deterministic workspace scaffolding that keeps a repository's AI context (memory, vocabulary, plans, decisions, review artifacts) healthy and machine-checkable.

## Operating Rules

- Inside this repo ALWAYS run the local CLI: `npm run atlas` or `node bin/atlas.js`. Never run the published `npx @blazity-atlas/core` package against this worktree — the published `doctor --fix` would overwrite unreleased managed skill edits with the released versions (channel drift).
- Run the full `npm test` before any commit.
- Conventional commits matching the existing `git log --oneline -15` style: `type(scope): message`, first line only.
- English everywhere — code, comments, commits, docs.
- Vocabulary lives in `.ai/LANGUAGE.md`; decisions live in `.ai/decisions/adrs/`.

<!-- BEGIN ATLAS: artifact-paths -->

## Project context

When a project decision affects the task, follow its entry in the [memory index](.ai/memory/README.md). Consult the [vocabulary](.ai/LANGUAGE.md) when a term matters.

For behavior changes, run the relevant existing check within the task's permissions. Apply accepted amendments. Check every original requirement against observed behavior, including a counterexample. State any unverified scope. Report missing requirements or conflicts before changing expectations.

Use the [workspace config](.ai/config.json) to route new records through enabled paths and aliases. Leave disabled paths unused. Edit existing records in place. Move documents only with explicit approval.

Record each decision once, with its reason and source. Omit personal details, private discussions and absolute local paths.

<!-- END ATLAS: artifact-paths -->
