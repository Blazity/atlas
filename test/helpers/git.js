import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export async function createGitRepo(cwd) {
  await execFileAsync("git", ["init", "-b", "main"], { cwd });
  await execFileAsync("git", ["config", "user.name", "Atlas Test"], { cwd });
  await execFileAsync("git", ["config", "user.email", "test@example.com"], { cwd });
}

export async function commitAll(cwd, message = "test setup") {
  await execFileAsync("git", ["add", "."], { cwd });
  await execFileAsync("git", ["commit", "-m", message], { cwd });
}

export async function temporaryRepo(t) {
  const cwd = await mkdtemp(path.join(tmpdir(), "atlas-project-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  await createGitRepo(cwd);
  return cwd;
}
