import { expect, test } from "vitest";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const HOOK = join(import.meta.dirname, "../../plugins/bonsai/hooks/deny-hook-bypass.ts");

const run = (command: string) => {
  const input = JSON.stringify({ tool_input: { command }, tool_name: "Bash" });
  const { status, stdout } = spawnSync("node", [HOOK], { encoding: "utf8", input });
  expect(status).toBe(0);
  return stdout;
};

test.concurrent.each([
  "git commit --no-verify -m x",
  'git commit -m "x" --no-verify',
  "git commit --no-veri -m x",
  "git commit -n -m x",
  "git commit -anm x",
  "git -C dir commit --no-verify",
  "git add a && git commit -F msg --no-verify",
  "git push --no-verify",
  "LEFTHOOK=0 git commit -m x",
  "env LEFTHOOK=false git commit -m x",
  "export LEFTHOOK=0; git commit -m x",
  "LEFTHOOK_EXCLUDE=proofread git commit -m x",
  "git -c core.hooksPath=/dev/null commit -m x",
  "git config core.hooksPath /dev/null",
  "bash -lc 'git commit --no-verify -m x'",
  "git commit -F - --no-verify <<'EOF'\nit's\nEOF",
])("Git フックを回避するコマンドを拒否する: %s", (command) => {
  expect(run(command)).toContain('"permissionDecision":"deny"');
});

test.concurrent.each([
  "git commit -m x",
  'git commit -m "--no-verify を禁止する"',
  "git commit -m --no-verify",
  "git commit -mn",
  "git commit -F notes",
  "git commit -F - <<'EOF'\n--no-verify を禁止する\nEOF",
  "git push -n",
  "git log -n 3",
  "git log --grep=--no-verify",
  "git config --get core.hooksPath",
  "grep -- --no-verify file",
  "LEFTHOOK=1 git commit -m x",
  "echo 'unclosed",
])("Git フックを回避しないコマンドを許可する: %s", (command) => {
  expect(run(command)).toBe("");
});
