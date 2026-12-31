import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { delimiter, join, resolve } from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { expect, onTestFinished, test } from "vitest";
import { tmpdir } from "node:os";

const pass = { id: 0, quote: "", reason: "", rule: "pass", suggestion: "" };
const typo = { id: 0, quote: "をを", reason: "duplicate", rule: "typo", suggestion: "を" };

const fixture = () => {
  const cwd = mkdtempSync(join(tmpdir(), "proofread-test-"));
  onTestFinished(() => rmSync(cwd, { force: true, recursive: true }));
  const write = (file: string, text: string) => writeFileSync(join(cwd, file), text);
  const git = (...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8" });
  git("init", "-q");
  const log = join(cwd, "request");
  const reviewer = (bin: string, body: string) => {
    write(
      bin,
      `#!/usr/bin/env node
const fs = require("node:fs");
fs.appendFileSync(${JSON.stringify(log)}, fs.readFileSync(0, "utf8"));
${body}
`,
    );
    chmodSync(join(cwd, bin), 0o755);
  };
  const reply = (results: unknown[]) => {
    const output = JSON.stringify({ is_error: false, structured_output: { results } });
    reviewer("claude", `console.log(${JSON.stringify(output)})`);
  };
  const run = (args: string[] = ["--staged"]) =>
    spawnSync(process.execPath, [resolve("src/cli/index.ts"), "proofread", ...args], {
      cwd,
      encoding: "utf8",
      env: { ...process.env, PATH: cwd + delimiter + process.env.PATH },
      timeout: 5000,
    });
  return { cwd, git, log, reply, reviewer, run, write };
};

test("checks the index once without sending unrelated code or unstaged text", () => {
  const { git, log, reply, run, write } = fixture();
  write("a.ts", '// 変更をを保存する。\nconst hidden = "秘密";\n');
  write("b.md", "保存する。\n\n~~~\n除外\n~~~\n");
  git("add", "a.ts", "b.md");
  write("a.ts", "// 未ステージ\n");
  const before = git("diff", "--cached");
  reply([typo, { ...pass, id: 1 }]);
  const result = run();
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("a.ts:1 [typo]");
  expect(git("diff", "--cached")).toBe(before);
  expect(git("diff")).toContain("未ステージ");
  const request = readFileSync(log, "utf8");
  expect(request).toContain("変更をを保存する。");
  expect(request).not.toMatch(/秘密|未ステージ|除外|a\.ts/u);
  expect(request.match(/"id":0/gu)).toHaveLength(1);
});

test("skips the reviewer when no Japanese prose changed", () => {
  const { git, log, reply, run, write } = fixture();
  reply([]);
  write("a.ts", 'const a = "変数"; // English\n');
  git("add", "a.ts");
  expect(run().status).toBe(0);
  expect(existsSync(log)).toBe(false);
});

test("leaves spacing checks to ja-style when invoked directly", () => {
  const { git, log, reply, run, write } = fixture();
  reply([pass]);
  write("a.ts", "// 日本語API\n");
  git("add", "a.ts");
  expect(run().status).toBe(0);
  expect(readFileSync(log, "utf8")).toContain("日本語API");
});

test("runs proofread only after ja-style passes even with parallel pre-commit jobs", () => {
  const { cwd, git, log, reply, write } = fixture();
  write("package.json", "{}");
  write("lefthook.yml", `extends: [${JSON.stringify(resolve("configs/lefthook/base.yml"))}]\npre-commit:\n  parallel: true\n`);
  write("bonsai", `#!/bin/sh\nexec node "${resolve("src/cli/index.ts")}" "$@"\n`);
  chmodSync(join(cwd, "bonsai"), 0o755);
  reply([pass]);
  const check = (text: string) => {
    write("a.md", text);
    git("add", "a.md");
    return spawnSync("lefthook", ["run", "pre-commit"], {
      cwd,
      encoding: "utf8",
      env: { ...process.env, PATH: cwd + delimiter + process.env.PATH },
    });
  };
  const invalid = check("日本語API");
  expect(invalid.status).toBe(1);
  expect(invalid.stdout + invalid.stderr).toContain("space-between");
  expect(existsSync(log)).toBe(false);
  const valid = check("日本語 API");
  expect(valid.status, valid.stdout + valid.stderr).toBe(0);
  expect(readFileSync(log, "utf8")).toContain("日本語 API");
});

test("checks test titles and error messages with Codex", () => {
  const { git, log, reviewer, run, write } = fixture();
  write("a.ts", 'test("検査する", () => { throw new Error("保存をを中止した。"); });\n');
  git("add", "a.ts");
  reviewer(
    "codex",
    `console.log(JSON.stringify({results: ${JSON.stringify([pass, { ...typo, id: 1 }])}}))`,
  );
  expect(run(["--staged", "--reviewer", "codex"]).status).toBe(1);
  expect(readFileSync(log, "utf8")).toContain("検査する");
});

test("reports optional advice without blocking a commit", () => {
  const { git, reply, run, write } = fixture();
  write("a.md", "対象を確認する。");
  git("add", "a.md");
  reply([{ ...typo, quote: "対象", rule: "advice", suggestion: "範囲" }]);
  const result = run();
  expect(result.status).toBe(0);
  expect(result.stderr).toContain("a.md:1 [advice]");
});

test("rejects missing, duplicated and ungrounded results", () => {
  expect.hasAssertions();
  const { git, reply, run, write } = fixture();
  write("a.md", "変更する。\n保存する。");
  git("add", "a.md");
  const second = { ...pass, id: 1 };
  for (const results of [
    [pass],
    [pass, pass],
    [typo, second],
    [{ ...pass, rule: "other" }, second],
  ]) {
    reply(results);
    expect(run().status).toBe(2);
  }
});

test("fails closed when the reviewer fails or returns invalid JSON", () => {
  expect.hasAssertions();
  const { git, reviewer, run, write } = fixture();
  write("a.md", "保存する。");
  git("add", "a.md");
  for (const body of ["process.exit(1)", "console.log('invalid')", "console.log('{}')"]) {
    reviewer("claude", body);
    expect(run().status).toBe(2);
  }
});

test("rejects a result for an obsolete index", () => {
  const { git, reviewer, run, write } = fixture();
  write("a.md", "保存する。");
  git("add", "a.md");
  write("a.md", "再試行する。");
  reviewer(
    "claude",
    `
require("node:child_process").execFileSync("git", ["add", "a.md"], { cwd: ${JSON.stringify(git("rev-parse", "--show-toplevel").trim())} });
console.log(JSON.stringify({is_error: false, structured_output: {results: [${JSON.stringify(pass)}]}}));`,
  );
  const result = run();
  expect(result.status).toBe(2);
  expect(result.stderr).toContain("index changed");
});
