import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
// Repo paths are compared as text, so they need "/" on Windows too.
import { dirname, join } from "node:path/posix";
import { fileURLToPath } from "node:url";

const map = "docs/verification/features.md";
const principles = "docs/contributing/principles.md";
const read = (p) => readFileSync(p, "utf8");
function links(file, text = read(file)) {
  return [...text.matchAll(/\[([^\]]+)\]\(([^)]+)\)/g)].flatMap(
    ([, label, ref]) => {
      if (/^(https?:|#|mailto:)/.test(ref)) return [];
      const [path, anchor] = ref.split("#");
      const target = join(dirname(file), path);
      assert(
        !target.startsWith("..") && existsSync(target),
        `${file}: broken link ${ref}`,
      );
      if (anchor && target.endsWith(".md")) {
        const headings = [...read(target).matchAll(/^#+ (.*)$/gm)].map(
          ([, h]) =>
            h
              .toLowerCase()
              .replace(/[^a-z0-9 -]/g, "")
              .replaceAll(" ", "-"),
        );
        assert(
          headings.includes(anchor),
          `${file}: missing #${anchor} in ${target}`,
        );
      }
      return [{ target, label }];
    },
  );
}
export function check() {
  const decisions = new Map(),
    specs = new Map(),
    ids = new Set(),
    features = new Map();
  function unique(id, file) {
    assert(id && !ids.has(id), `${file}: missing or duplicate ID ${id}`);
    ids.add(id);
  }
  for (const name of readdirSync("docs/decisions").filter((n) =>
    n.endsWith(".md"),
  )) {
    const file = join("docs/decisions", name),
      id = read(file).match(/^---\nid: (DEC-[A-Z0-9-]+)\n---/u)?.[1];
    unique(id, file);
    decisions.set(file, id);
  }
  const globals = [...decisions].filter(([, id]) =>
    id.startsWith("DEC-GLOBAL-"),
  );
  const index = links(principles);
  assert(
    globals.length >= 5 &&
      globals.every(([target, label]) =>
        index.some((l) => l.target === target && l.label === label),
      ),
    "Missing global decision in principles",
  );
  for (const dir of readdirSync("openspec/specs", {
    withFileTypes: true,
  }).filter((d) => d.isDirectory())) {
    const file = `openspec/specs/${dir.name}/spec.md`;
    specs.set(file, dir.name);
    let rule,
      scenarios = 0;
    for (const [, kind, id] of read(file).matchAll(
      /^#{3,4} (Requirement|Scenario): (\S+)/gm,
    )) {
      unique(id, file);
      if (kind === "Requirement") {
        assert(!rule || scenarios, `${rule}: missing scenario`);
        assert(
          /^[A-Z][A-Z0-9-]*-\d{3}$/.test(id),
          `${file}: invalid requirement ${id}`,
        );
        rule = id;
        scenarios = 0;
      } else {
        assert(
          rule &&
            id.startsWith(rule + "-S") &&
            /^\d+$/.test(id.slice(rule.length + 2)),
          `${file}: orphan scenario ${id}`,
        );
        scenarios++;
      }
    }
    assert(rule && scenarios, `${file}: missing requirement or scenario`);
  }
  const graph = new Map();
  for (const file of [...decisions.keys(), ...specs.keys()]) {
    const targets = new Set();
    for (const { label, target } of links(file)) {
      if (
        label.startsWith("DEC-") ||
        (decisions.has(file) &&
          decisions.get(target)?.startsWith("DEC-GLOBAL-"))
      )
        assert.equal(
          decisions.get(target),
          label,
          `${file}: wrong decision link ${label}`,
        );
      targets.add(target);
    }
    graph.set(file, targets);
  }
  for (const [file, targets] of graph) {
    const global = decisions.get(file)?.startsWith("DEC-GLOBAL-");
    const counterpart = global || specs.has(file) ? decisions : specs;
    assert(
      [...targets].some((t) => counterpart.has(t)),
      `${file}: missing decision or capability link`,
    );
    for (const target of targets) {
      if (
        !counterpart.has(target) ||
        decisions.get(target)?.startsWith("DEC-GLOBAL-")
      )
        continue;
      assert(
        graph.get(target).has(file),
        `${target}: missing link back to ${file}`,
      );
    }
  }
  for (const line of read(map)
    .split("\n")
    .filter((l) => /^\|\s*\[/.test(l))) {
    const cells = line
      .split("|")
      .slice(1, -1)
      .map((c) => c.trim());
    assert(
      cells.length === 5 && cells.every(Boolean),
      `Expected five populated cells in ${line}`,
    );
    const [spec] = links(map, cells[0]);
    const [source] = links(map, cells[3]);
    const tests = links(map, cells[4]);
    const slug = spec.label;
    assert(
      specs.get(spec.target) === slug && !features.has(slug),
      `Invalid or duplicate map row ${slug}`,
    );
    assert(
      source &&
        /^(apps|packages)\//.test(source.target) &&
        statSync(source.target).isFile() &&
        tests.length,
      `${slug}: need code and a test`,
    );
    const paths = tests.map(({ target }) => target);
    assert(
      paths.every((p) => p.split("/")[1] === paths[0].split("/")[1]) &&
        paths.every(
          (t) =>
            /^(apps|packages)\/[\w-]+\/src\/tests\/[\w./-]+\.test\.tsx?$/.test(
              t,
            ) && statSync(t).isFile(),
        ),
      `${slug}: invalid test`,
    );
    features.set(slug, {
      spec: spec.target,
      source: source.target,
      tests: paths,
      decisions: [...graph.get(spec.target)]
        .filter((t) => decisions.has(t))
        .map((t) => decisions.get(t)),
    });
  }
  for (const slug of specs.values())
    assert(features.has(slug), `Missing feature row: ${slug}`);
  for (const file of [
    "AGENTS.md",
    "CONTRIBUTING.md",
    "docs/writing.md",
    ...readdirSync(".claude/skills")
      .map((d) => `.claude/skills/${d}/SKILL.md`)
      .filter(existsSync),
  ]) {
    const text = read(file);
    assert(
      links(
        file,
        text
          .split("\n")
          .filter((l) => l.includes("#global-decisions"))
          .join("\n"),
      ).some((l) => l.target === principles),
      `${file}: missing global decisions`,
    );
  }
  for (const file of [
    "docs/verification/README.md",
    map,
    "docs/verification/flows.md",
    "docs/agentic-development/README.md",
    "docs/agentic-development/history.md",
    "docs/contributing/hacker-rollout.md",
  ])
    links(file);
  console.log(
    `${decisions.size} decisions, ${specs.size} mapped capabilities, ${ids.size - decisions.size} requirement and scenario IDs`,
  );
  return features;
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const [command, slug, flag, ...extra] = process.argv.slice(2);
  const features = check();
  if (command === "check" && !slug) process.exit(0);
  const entry = features.get(slug);
  assert(
    command === "verify" &&
      entry &&
      [undefined, "--run"].includes(flag) &&
      !extra.length,
    "Use pnpm forge:verify <capability> [--run]. See " + map,
  );
  console.log(entry);
  if (flag)
    execFileSync("bash", ["scripts/verify-local.sh", ...entry.tests], {
      stdio: "inherit",
    });
}
