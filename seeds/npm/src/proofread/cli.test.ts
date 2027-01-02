import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { delimiter, join, resolve } from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { expect, onTestFinished, test } from "vitest";
import { tmpdir } from "node:os";

const fixture = () => {
  const cwd = mkdtempSync(join(tmpdir(), "proofread-test-"));
  onTestFinished(() => rmSync(cwd, { force: true, recursive: true }));
  const write = (file: string, text: string) => writeFileSync(join(cwd, file), text);
  const git = (...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8" });
  git("init", "-q");
  git("config", "user.name", "test");
  git("config", "user.email", "test@example.com");
  git("config", "commit.gpgsign", "false");
  const log = join(cwd, "request");
  const reviewer = (bin: string, body: string) => {
    write(
      bin,
      `#!/usr/bin/env node
const fs = require("node:fs");
const request = fs.readFileSync(0, "utf8");
fs.appendFileSync(${JSON.stringify(log)}, request);
${body}
`,
    );
    chmodSync(join(cwd, bin), 0o755);
  };
  const reply = (...answers: string[]) => reviewer("claude", `console.log(${JSON.stringify(answers.join("\n"))})`);
  const run = (args: string[] = ["--staged"]) =>
    spawnSync(process.execPath, [resolve("src/cli/index.ts"), "proofread", ...args], {
      cwd,
      encoding: "utf8",
      env: { ...process.env, PATH: cwd + delimiter + process.env.PATH },
      timeout: 5000,
    });
  return { cwd, git, log, reply, reviewer, run, write };
};

const sent = (log: string) => readFileSync(log, "utf8").split("\n## 入力\n\n").slice(1).join("\n");

test("checks the index once without sending distant code or unstaged text", () => {
  const { git, log, reply, run, write } = fixture();
  write("a.ts", `// 保存する感じ。\nconst near = "context";\n${"\n".repeat(60)}const hidden = "secret";\n`);
  git("add", "a.ts");
  write("a.ts", "// 未ステージ\n");
  const before = git("diff", "--cached");
  reply("前置き", "```", "a.ts:1-1 | comment | rewrite | 口語的な表現である", "```");
  const result = run();
  expect(result.status).toBe(1);
  expect(result.stderr).toBe("a.ts:1-1 rewrite 口語的な表現である\n");
  expect(git("diff", "--cached")).toBe(before);
  expect(git("diff")).toContain("未ステージ");
  expect(sent(log)).toContain(">     1 | // 保存する感じ。");
  expect(sent(log)).toContain("      2 | const near");
  expect(sent(log)).not.toMatch(/secret|未ステージ/u);
});

test("judges comments and Markdown with separate instructions", () => {
  const { git, log, reviewer, run, write } = fixture();
  write("a.ts", "// 理由。\n");
  write("b.md", "本文。\n");
  git("add", "a.ts", "b.md");
  reviewer(
    "claude",
    'console.log(request.startsWith("Markdown") ? "b.md:1-1 | text | keep" : "a.ts:1-1 | comment | keep")',
  );
  expect(run().status).toBe(0);
  const requests = readFileSync(log, "utf8");
  expect(requests).toContain("コードの変更に含まれるコメントに対して");
  expect(requests).toContain("Markdown の変更に含まれる本文に対して");
  expect(requests).toContain("| 限る | 限定する |");
  expect(requests).not.toMatch(/\{\{/u);
});

test("skips the reviewer when no line can contain a comment", () => {
  const { git, log, reply, run, write } = fixture();
  reply();
  write("a.ts", "const a = 1;\n");
  git("add", "a.ts");
  expect(run().status).toBe(0);
  expect(existsSync(log)).toBe(false);
});

test("runs proofread only after ja-style passes even with parallel pre-commit jobs", () => {
  const { cwd, git, log, reply, write } = fixture();
  write("package.json", "{}");
  write("lefthook.yml", `extends: [${JSON.stringify(resolve("configs/lefthook/base.yml"))}]\npre-commit:\n  parallel: true\n`);
  write("bonsai", `#!/bin/sh\nexec node "${resolve("src/cli/index.ts")}" "$@"\n`);
  chmodSync(join(cwd, "bonsai"), 0o755);
  reply("a.md:1-1 | text | keep");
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

test("accepts answers from Codex", () => {
  const { git, log, reviewer, run, write } = fixture();
  write("a.ts", "// 1 を代入する。\n");
  git("add", "a.ts");
  reviewer("codex", 'console.log("a.ts:1-1 | comment | delete | コードの説明である")');
  const result = run(["--staged", "--reviewer", "codex"]);
  expect(result.status).toBe(1);
  expect(result.stderr).toBe("a.ts:1-1 delete コードの説明である\n");
  expect(sent(log)).toContain("1 を代入する。");
});

test("retries an incomplete answer once and then fails", () => {
  expect.hasAssertions();
  const { git, log, reply, run, write } = fixture();
  write("a.ts", "// 理由。\n// 補足。\n");
  git("add", "a.ts");
  for (const answer of ["a.ts:1-1 | comment | keep", "a.ts:1-2 | comment | delete", "a.ts:1-2 | text | keep"]) {
    rmSync(log, { force: true });
    reply(answer);
    const result = run();
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("Incomplete proofreading results");
    expect(readFileSync(log, "utf8").match(/^## 入力$/gmu)).toHaveLength(2);
  }
});

test("fails closed when the reviewer fails", () => {
  const { git, reviewer, run, write } = fixture();
  write("a.md", "保存する。");
  git("add", "a.md");
  reviewer("claude", "process.exit(1)");
  expect(run().status).toBe(2);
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
console.log("a.md:1-1 | text | keep");`,
  );
  const result = run();
  expect(result.status).toBe(2);
  expect(result.stderr).toContain("index changed");
});

test("sends unchanged lines only as context", () => {
  const { git, log, reply, run, write } = fixture();
  write("a.ts", "// 既存の理由。\nconst a = 1;\n");
  git("add", "a.ts");
  git("commit", "-qm", "first");
  write("a.ts", "// 既存の理由。\nconst a = 1;\n// 追加の理由。\n");
  git("add", "a.ts");
  reply("a.ts:3-3 | comment | keep");
  expect(run().status).toBe(0);
  expect(sent(log)).toContain("      1 | // 既存の理由。");
  expect(sent(log)).toContain(">     3 | // 追加の理由。");
});

test("skips comments that only the merged branch added", () => {
  const { git, log, reply, run, write } = fixture();
  write("a.ts", "const a = 1;\n");
  git("add", "a.ts");
  git("commit", "-qm", "first");
  git("switch", "-qc", "other");
  write("a.ts", "// 相手の理由。\nconst a = 1;\n");
  git("commit", "-qam", "other");
  git("switch", "-q", "-");
  git("commit", "-q", "--allow-empty", "-m", "ours");
  git("merge", "-q", "--no-commit", "--no-ff", "other");
  reply();
  expect(run().status).toBe(0);
  expect(existsSync(log)).toBe(false);
  write("a.ts", "// 相手の理由。\n// 解消の理由。\nconst a = 1;\n");
  git("add", "a.ts");
  reply("a.ts:2-2 | comment | keep");
  expect(run().status).toBe(0);
  expect(sent(log)).toContain("      1 | // 相手の理由。");
  expect(sent(log)).toContain(">     2 | // 解消の理由。");
});
