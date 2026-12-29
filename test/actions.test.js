import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import { applyAction } from "../src/actions.js";

test("the action runner rejects a file move even when the destination is free", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "atlas-actions-"));
  try {
    const fromAbsolutePath = path.join(directory, "source.md");
    const toAbsolutePath = path.join(directory, "dest.md");
    await writeFile(fromAbsolutePath, "payload\n");
    await assert.rejects(
      applyAction({ type: "move", to: "dest.md", fromAbsolutePath, toAbsolutePath }),
      /Unknown action type: move/
    );

    assert.equal(await readFile(fromAbsolutePath, "utf8"), "payload\n");
    await assert.rejects(stat(toAbsolutePath), { code: "ENOENT" });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
