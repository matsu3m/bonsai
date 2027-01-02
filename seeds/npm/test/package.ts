import { execFileSync, spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { linkSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { tmpdir } from "node:os";

const root = mkdtempSync(join(tmpdir(), "bonsai-"));
const pack = join(root, "node_modules/@matsu3m/bonsai");
const load = (name: string) => readFileSync(join(root, name), "utf8");
const save = (name: string, value: string) => writeFileSync(join(root, name), value);
const run = (status: number, ...args: string[]) => {
  const result = spawnSync(process.execPath, [join(pack, "dist/cli/index.js"), ...args], { cwd: root, encoding: "utf8" });
  assert.equal(result.status, status, result.stderr);
  return status === 2 ? result.stderr : result.stdout;
};

try {
  const archive = execFileSync("npm", ["pack", "--ignore-scripts", "--silent", "--pack-destination", root], { encoding: "utf8" }).trim();
  mkdirSync(pack, { recursive: true });
  execFileSync("tar", ["-xzf", join(root, archive), "-C", pack, "--strip-components=1"]);
  for (const file of ["LICENSE", "README.md"]) {
    assert.equal(readFileSync(join(pack, file), "utf8"), readFileSync(resolve("../..", file), "utf8"));
  }
  for (const file of ["proofread/prompt.md", "proofread/code-comment-style.md", "proofread/japanese-writing.md"]) {
    assert.equal(readFileSync(join(pack, "dist", file), "utf8"), readFileSync(join("src", file), "utf8"));
  }
  for (const name of ["smol-toml", "yaml", "oxfmt", "oxlint", "oxlint-tsgolint"]) {
    symlinkSync(resolve("node_modules", name), join(root, "node_modules", name), "dir");
  }
  save("package.json", '{"type":"module"}');
  save("review.mjs", [
    'import { previewAnnotations, viteFinal } from "@matsu3m/bonsai/storybook-review";',
    'import assert from "node:assert/strict";',
    'import { accessSync } from "node:fs";',
    'const dev = { configDir: ".", configType: "DEVELOPMENT" };',
    'const prod = { configDir: ".", configType: "PRODUCTION" };',
    'const entries = previewAnnotations(["existing"], dev);',
    'assert.equal(entries[0], "existing");',
    'accessSync(entries[1]);',
    'assert.deepEqual(previewAnnotations(["existing"], prod), ["existing"]);',
    'assert.deepEqual(viteFinal({}, prod), {});',
    'assert.equal(viteFinal({ plugins: ["existing"] }, dev).plugins.length, 2);',
  ].join("\n"));
  execFileSync(process.execPath, ["review.mjs"], { cwd: root });
  mkdirSync(join(root, ".storybook"));
  assert.equal(run(0, "storybook-review", "list"), "[]\n");
  run(2, "storybook-review", "respond", "missing-id", "resolved");
  save("tsconfig.json", '{"extends":"@matsu3m/bonsai/typescript/base.json","compilerOptions":{"strict":true,"types":[]}}');
  save("index.ts", [
    'import base from "@matsu3m/bonsai/oxlint/base";',
    'import format from "@matsu3m/bonsai/oxfmt/base";',
    'import react from "@matsu3m/bonsai/oxlint/react";',
    'if (!base.rules || !react.extends || !format.printWidth) throw new Error("Missing presets");',
  ].join("\n"));
  execFileSync(process.execPath, ["index.ts"], { cwd: root });
  execFileSync(resolve("node_modules/.bin/tsc"), ["-p", "."], { cwd: root, stdio: "inherit" });
  save("oxfmt.config.ts", 'export { default } from "@matsu3m/bonsai/oxfmt/base";\n');
  const wide = `export const wide = [${Array.from({ length: 10 }, (_, index) => `"item${index}"`).join(", ")}];\n`;
  assert.ok(wide.length > 101 && wide.length <= 121);
  save("wide.ts", wide);
  save("unformatted.ts", "export const value = {a:1}\n");
  const oxfmt = (...args: string[]) => spawnSync(resolve("node_modules/.bin/oxfmt"), args, { cwd: root, encoding: "utf8" });
  assert.equal(oxfmt("--check", "wide.ts").status, 0);
  assert.notEqual(oxfmt("--check", "unformatted.ts").status, 0);
  save("oxlint.config.ts", 'export { default } from "@matsu3m/bonsai/oxlint/base";\n');
  mkdirSync(join(root, "node_modules/.bin"));
  symlinkSync(resolve("node_modules/.bin/tsgolint"), join(root, "node_modules/.bin/tsgolint"));
  save("unsafe.ts", 'export const unsafe: string = JSON.parse("1");\n');
  const lint = spawnSync(resolve("node_modules/.bin/oxlint"), ["unsafe.ts"], { cwd: root, encoding: "utf8", timeout: 60_000 });
  assert.match(lint.stdout, /no-unsafe-assignment/u);
  save("Cargo.toml", '[workspace]\nmembers = []\n\n[workspace.lints.clippy]\ntoo_many_arguments = "warn"\n');
  save("clippy.toml", 'disallowed-methods = ["example::method"]\n');
  save("pnpm-workspace.yaml", "packages:\n  - apps/*\nsaveExact: false # retained\n");
  save("mise.toml", '[settings]\nlockfile = false\n[tools]\nnode = "24"\n');
  run(0, "init", "editorconfig", "mise", "pnpm", "rust");
  run(2, "init");
  const config = { keep: ["workspace.lints.clippy.too_many_arguments"], targets: ["editorconfig", "mise", "pnpm", "rust"] };
  save("bonsai.json", JSON.stringify(config));
  assert.match(run(1, "check"), /Cargo\.toml/u);
  assert.equal(load("mise.toml"), '[settings]\nlockfile = false\n[tools]\nnode = "24"\n');
  run(0, "sync");
  assert.match(load("Cargo.toml"), /too_many_arguments = "warn"/u);
  assert.match(load("Cargo.toml"), /unsafe_code = "deny"/u);
  assert.match(load("clippy.toml"), /example::method/u);
  assert.match(load("mise.toml"), /node = "24"/u);
  assert.match(load("pnpm-workspace.yaml"), /saveExact: true # retained/u);
  assert.match(load(".editorconfig"), /insert_final_newline = true/u);
  assert.match(load(".cargo/config.toml"), /10 days/u);
  assert.equal(run(0, "check"), "");
  assert.equal(run(0, "sync"), "");
  save("mise.toml", "[settings]\nlockfile = false\n");
  save("Cargo.toml", "[invalid");
  run(2, "sync");
  assert.equal(load("mise.toml"), "[settings]\nlockfile = false\n");
  save("bonsai.json", '{"targets":["mise"],"keep":["settings.unknown"]}');
  assert.match(run(2, "sync"), /settings\.unknown/u);
  save("bonsai.json", '{"targets":["mise"]}');
  save("mise.toml", '[settings]\r\n  lockfile=false # retained\r\n[tools]\r\nnode = "24"\r\n');
  run(0, "sync");
  assert.equal(load("mise.toml"), '[settings]\r\n  lockfile=true # retained\r\n  minimum_release_age = "10d"\r\n[tools]\r\nnode = "24"\r\n');
  assert.equal(run(0, "sync"), "");
  for (const original of [
    "settings = { lockfile = false }\n",
    "settings.lockfile = false\n",
    '[settings]\nnotes = """\nlockfile = false\n"""\nlockfile = false\n',
  ]) {
    save("mise.toml", original);
    assert.match(run(2, "sync"), /Cannot preserve unrelated settings.*settings\.lockfile/u);
    assert.equal(load("mise.toml"), original);
  }
  save("bonsai.json", '{"targets":["editorconfig"]}');
  save(".editorconfig", "[*.md]\nindent_size = 4\n");
  run(2, "sync");
  assert.match(load(".editorconfig"), /indent_size = 4/u);
  save("bonsai.json", '{"targets":["pnpm"]}');
  save("pnpm-workspace.yaml", 'options:\n  saveExact: false\n"saveExact": false # retained\n');
  run(0, "sync");
  assert.match(load("pnpm-workspace.yaml"), /options:\n {2}saveExact: false\n"saveExact": true # retained/u);
  assert.equal(run(0, "sync"), "");
  linkSync(join(root, "pnpm-workspace.yaml"), join(root, "linked.yaml"));
  assert.match(run(2, "sync"), /linked or special file/u);
  rmSync(join(root, "pnpm-workspace.yaml"));
  symlinkSync(join(root, "mise.toml"), join(root, "pnpm-workspace.yaml"));
  run(2, "sync");
} finally {
  rmSync(root, { force: true, recursive: true });
}
