# Security Policy

## Supported versions

The latest published minor of `@blazity-atlas/core` receives security fixes.

## Reporting a vulnerability

Use GitHub private vulnerability reporting: open the repository's Security
tab and click "Report a vulnerability". Do not open public issues for
vulnerabilities.

## Scope

Workspace checks run locally. Only an explicit update check contacts npm.
The CLI writes plain files and repo-internal symlinks (`.claude/skills`, `.agents/skills`,
`.cursor/skills`) into the target repository. The highest-impact class of issue is
anything that lets `init` or `doctor --fix` write outside the repository root
(path traversal or symlink escape) — report those privately.

## Local context checks

The local context scan in `atlas doctor` and `atlas status` reads the root agent instructions, vocabulary, Markdown memory, decisions, ADRs and enabled results, plus the configured skills and Claude and Cursor rules. Plans and research directories are outside the scan unless they overlap a scanned path. It reads text and metadata without running project scripts.

Scan findings are advisory and have no repair actions. If a target is unreadable, the scan keeps other findings and reports `security-scan-failed` once. The separate structural check treats an unreadable managed skill as a manual conflict to prevent accidental overwrite. Resolve access before repairing it. A match can be a harmless example, and a clean result cannot guarantee that instructions are trustworthy.
