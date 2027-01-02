import { execFileSync, spawnSync } from "node:child_process";
import { expect, onTestFinished, test } from "vitest";
import { join, resolve } from "node:path";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";

const fixture = () => {
  const cwd = mkdtempSync(join(tmpdir(), "yomiyasu-test-"));
  onTestFinished(() => rmSync(cwd, { force: true, recursive: true }));
  const home = join(cwd, "home");
  const write = (file: string, text: string) => writeFileSync(join(cwd, file), text);
  const git = (...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8" });
  git("init", "-q");
  git("config", "user.name", "test");
  git("config", "user.email", "test@example.com");
  git("config", "commit.gpgsign", "false");
  const skill = (body: string) => {
    const scripts = join(home, ".claude/skills/yomiyasu/scripts");
    mkdirSync(scripts, { recursive: true });
    writeFileSync(join(scripts, "yomiyasu_check.py"), `import sys\ntext = sys.stdin.buffer.read().decode()\n${body}\n`);
  };
  const run = () =>
    spawnSync(process.execPath, [resolve("src/cli/index.ts"), "yomiyasu", "--staged"], {
      cwd,
      encoding: "utf8",
      env: { ...process.env, HOME: home },
      timeout: 5000,
    });
  return { git, run, skill, write };
};

const recorded = 'sys.exit("保存する" not in text)';

test("accepts a staged document that matches a yomiyasu record", () => {
  const { git, run, skill, write } = fixture();
  skill(recorded);
  write("a.md", "保存する。\n");
  git("add", "a.md");
  write("a.md", "ステージしていない変更。\n");
  expect(run().status).toBe(0);
});

test("rejects a staged document without a matching record", () => {
  const { git, run, skill, write } = fixture();
  skill(recorded);
  write("a.md", "削除する。\n");
  git("add", "a.md");
  const result = run();
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("a.md");
});

test("ignores code, unchanged documents and English documents", () => {
  const { git, run, write } = fixture();
  write("old.md", "既存の文章。\n");
  git("add", "old.md");
  git("commit", "-qm", "first");
  git("mv", "old.md", "new.md");
  write("a.ts", "// 変更の理由。\n");
  write("b.md", "English only.\n");
  git("add", "a.ts", "b.md");
  expect(run().status).toBe(0);
});

test("fails when yomiyasu is missing or cannot verify the record", () => {
  const { git, run, skill, write } = fixture();
  write("a.md", "保存する。\n");
  git("add", "a.md");
  expect(run().status).toBe(2);
  skill("sys.exit(3)");
  expect(run().status).toBe(2);
});
