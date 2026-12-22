import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";

test("the contract check rejects drift in a copy of the real documentation", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "forge-docs-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const path of [
    "docs",
    "openspec",
    "AGENTS.md",
    "CONTRIBUTING.md",
    "README.md",
  ])
    cpSync(path, join(dir, path), { recursive: true });
  // Windows only allows folder links without admin rights if they're junctions.
  for (const path of [".claude", "apps", "packages", "scripts", ".github"])
    symlinkSync(resolve(path), join(dir, path), "junction");
  const check = () =>
    execFileSync(process.execPath, [resolve("scripts/forge.mjs"), "check"], {
      cwd: dir,
      stdio: "pipe",
    });
  check();
  function reject(file, transform, reason) {
    const path = join(dir, file),
      data = readFileSync(path, "utf8");
    writeFileSync(path, transform(data));
    assert.throws(check, reason);
    writeFileSync(path, data);
  }
  reject(
    "docs/verification/features.md",
    (s) => s.replace(/^\|\s*\[.*$/m, ""),
    /Missing feature row/,
  );
  reject(
    "openspec/specs/forms/spec.md",
    (s) => s.replace("FORMS-001-S1", "FORMS-999-S1"),
    /orphan scenario/,
  );
  reject(
    "openspec/specs/forms/spec.md",
    (s) => s.replace("FORMS-002 ", "FORMS-001 "),
    /duplicate ID/,
  );
  reject(
    "docs/decisions/hacker-identity.md",
    (s) => s.replace("global-history.md", "global-community.md"),
    /wrong decision link/,
  );
  reject(
    "docs/decisions/hacker-identity.md",
    (s) => s.replace("hacker-applications/spec.md", "forms/spec.md"),
    /missing link back/,
  );
});
