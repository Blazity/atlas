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

`atlas doctor` and `atlas status` inspect local AI instructions, project memory, enabled artifact directories and skill files. The check reads text and file metadata offline. It never runs project scripts. The JSON reports include the source file, line, pattern and suggested action when available.

These findings are advisory. They do not change the exit code. The scanner has no repair actions. Review the source before deciding whether to edit it. A match can be a harmless example, and a clean result cannot guarantee that instructions are trustworthy. If a file cannot be read, doctor keeps the findings from other files, reports `security-scan-failed` once and continues its structural checks.
