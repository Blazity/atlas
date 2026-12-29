import { readFileSync, writeFileSync } from "node:fs";

import { managedSkillNames } from "../src/config.js";
import { packageVersion, parseVersion } from "../src/version.js";

if (!parseVersion(packageVersion)) throw new Error("Atlas requires an exact package version.");
const check = process.argv.includes("--check");
const versionBlock = [
  "## CLI version",
  "",
  `Match \`@blazity-atlas/core@${packageVersion}\` exactly, including prerelease suffixes. Check local \`atlas --version\` (Atlas Core: \`node bin/atlas.js --version\`). Reuse that executable.`,
  "",
  "Mismatch? Stop before writes. Show both versions. Offer to upgrade the CLI or downgrade this skill to match. Reverse for a newer CLI. Offer the pinned CLI if missing. Explain unavailable options. Wait for approval.",
  "",
  "Keep local edits and all companion files together. Never relabel a pin, force repair or allow CLI document moves, even after downgrade. Reload the selected skill and recheck the version.",
  ""
].join("\n");

function sync(file, render) {
  const url = new URL(`../${file}`, import.meta.url);
  const original = readFileSync(url, "utf8");
  const expected = render(original);
  if (expected === original) return;
  if (check) {
    console.error(`${file} must match Atlas ${packageVersion}. Run npm run sync:skills.`);
    process.exitCode = 1;
  } else {
    writeFileSync(url, expected);
  }
}

for (const name of managedSkillNames) {
  sync(`skills/${name}/SKILL.md`, (source) => {
    const pin = /^  atlas-cli-version: "[^"]+"$/m;
    const block = /^## CLI version\n[\s\S]*?(?=^## )/m;
    if (!pin.test(source) || !block.test(source)) throw new Error(`Missing version fields in ${name}`);
    return source.replace(pin, `  atlas-cli-version: "${packageVersion}"`).replace(block, versionBlock + "\n");
  });
}

sync(".claude-plugin/plugin.json", (source) => {
  const plugin = JSON.parse(source);
  if (plugin.version === packageVersion) return source;
  if (typeof plugin.version !== "string") throw new Error("Missing Atlas plugin version.");
  const updated = source.replace(/"version"\s*:\s*"[^"]+"/, `"version": "${packageVersion}"`);
  if (JSON.parse(updated).version !== packageVersion) throw new Error("Could not update Atlas plugin version.");
  return updated;
});
