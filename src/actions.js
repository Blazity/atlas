import { mkdir, rm, symlink, lstat, readlink } from "node:fs/promises";
import path from "node:path";

import { pathExists, writeText } from "./repo.js";

export async function applyAction(action) {
  if (action.type === "mkdir") {
    await mkdir(action.absolutePath, { recursive: true });
    return;
  }

  if (action.type === "write") {
    await mkdir(path.dirname(action.absolutePath), { recursive: true });
    await writeText(action.absolutePath, action.content);
    return;
  }

  if (action.type === "symlink") {
    await mkdir(path.dirname(action.absolutePath), { recursive: true });
    if (await pathExists(action.absolutePath)) {
      const stats = await lstat(action.absolutePath);
      if (stats.isSymbolicLink() && action.previousTarget === (await readlink(action.absolutePath))) {
        await rm(action.absolutePath);
      } else {
        throw new Error(`Refusing to replace an unexpected entry at ${action.relativePath}`);
      }
    }
    await symlink(action.target, action.absolutePath);
    return;
  }

  throw new Error(`Unknown action type: ${action.type}`);
}
