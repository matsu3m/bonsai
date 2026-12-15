import { expect, test } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";

const CLI = join(import.meta.dirname, "../../../plugins/bonsai/hooks/cli.ts");
const SESSION = "session-1";

let repo = "";

const git = (...args: string[]) => {
  spawnSync("git", ["-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", ...args], { cwd: repo });
};
const stage = (file: string, text: string) => {
  writeFileSync(join(repo, file), text);
  git("add", file);
};

// フックの標準出力を返す。空なら、コマンドを止めていない。
const hook = (command: string, session = SESSION, cwd = repo) => {
  const input = JSON.stringify({ cwd, session_id: session, tool_input: { command }, tool_name: "Bash" });
  return spawnSync("node", [CLI], { encoding: "utf8", input }).stdout;
};
const approve = (session = SESSION) => spawnSync("node", [CLI, "approve", session], { cwd: repo, encoding: "utf8" });

const withRepo = (body: () => void) => {
  repo = mkdtempSync(join(tmpdir(), "pre-commit-review-"));
  try {
    git("init", "--quiet");
    git("config", "user.name", "test");
    git("config", "user.email", "test@example.com");
    body();
  } finally {
    rmSync(repo, { force: true, recursive: true });
  }
};

test("コミット以外のコマンドは止めない", () => {
  expect.hasAssertions();
  withRepo(() => {
    stage("a.json", "{}\n");
    expect(hook("git status")).toBe("");
    expect(hook("ls -la")).toBe("");
  });
});

test("確認していないステージ済みの差分があるコミットは、止めて確認の手順を伝える", () => {
  expect.hasAssertions();
  withRepo(() => {
    stage("a.json", "{}\n");
    const output = hook('git commit -m "メッセージ"');
    expect(output).toContain('"permissionDecision":"deny"');
    expect(output).toContain("cli.ts' plan");
    expect(output).toContain(`approve '${SESSION}'`);
  });
});

test("approve で記録したあとのコミットは通す", () => {
  expect.hasAssertions();
  withRepo(() => {
    stage("a.json", "{}\n");
    expect(approve().status).toBe(0);
    expect(hook("git commit -m x")).toBe("");
  });
});

test("approve のあとに差分が変わると、再び止める", () => {
  expect.hasAssertions();
  withRepo(() => {
    stage("a.json", "{}\n");
    approve();
    stage("a.json", '{"a":1}\n');
    expect(hook("git commit -m x")).toContain('"permissionDecision":"deny"');
  });
});

test("別のセッションの approve は使わない", () => {
  expect.hasAssertions();
  withRepo(() => {
    stage("a.json", "{}\n");
    approve("session-2");
    expect(hook("git commit -m x")).toContain('"permissionDecision":"deny"');
  });
});

test("ステージ済みの差分がないコミットは通す", () => {
  expect.hasAssertions();
  withRepo(() => {
    expect(hook("git commit -m x")).toBe("");
  });
});

test("ステージ済みの差分がないときの approve は失敗する", () => {
  expect.hasAssertions();
  withRepo(() => {
    expect(approve().status).toBe(1);
  });
});

test("ステージ済みの差分以外をコミットする指定は、止めて理由を伝える", () => {
  expect.hasAssertions();
  withRepo(() => {
    stage("a.json", "{}\n");
    for (const command of ["git commit -a -m x", "git commit -am x", "git commit --all -m x", "git commit a.md"]) {
      expect(hook(command)).toContain("対象外");
    }
  });
});

test("閉じていない引用符があるコマンドは、解析できないとして止める", () => {
  expect.hasAssertions();
  withRepo(() => {
    stage("a.json", "{}\n");
    expect(hook('git commit -m "閉じていない')).toContain("コミット操作を解析できない");
  });
});

test("引用符の中の git commit は、コミットとして扱わない", () => {
  expect.hasAssertions();
  withRepo(() => {
    stage("a.json", "{}\n");
    expect(hook('echo "git commit -m x"')).toBe("");
  });
});

test("&& や改行で区切られた後ろのコミットも検出する", () => {
  expect.hasAssertions();
  withRepo(() => {
    stage("a.json", "{}\n");
    expect(hook("git add a.md && git commit -m x")).toContain('"permissionDecision":"deny"');
    expect(hook("echo start\ngit commit -m x")).toContain('"permissionDecision":"deny"');
  });
});

test("環境変数や env を前置したコミットも検出する", () => {
  expect.hasAssertions();
  withRepo(() => {
    stage("a.json", "{}\n");
    expect(hook("GIT_AUTHOR_NAME=x git commit -m x")).toContain('"permissionDecision":"deny"');
    expect(hook("env LANG=C git commit -m x")).toContain('"permissionDecision":"deny"');
  });
});

test("cd と git -C で移動した先のリポジトリの差分を確認する", () => {
  expect.hasAssertions();
  withRepo(() => {
    stage("a.json", "{}\n");
    const elsewhere = mkdtempSync(join(tmpdir(), "pre-commit-review-other-"));
    try {
      mkdirSync(join(repo, "sub"));
      expect(hook("cd sub && git commit -m x", SESSION, elsewhere)).toContain('"permissionDecision":"deny"');
      expect(hook(`git -C ${repo} commit -m x`, SESSION, elsewhere)).toContain('"permissionDecision":"deny"');
    } finally {
      rmSync(elsewhere, { force: true, recursive: true });
    }
  });
});

test("同じコマンドの中で commit の前にステージを変えると、差分が確定しないため止める", () => {
  expect.hasAssertions();
  withRepo(() => {
    expect(hook("git add a.md && git commit -m x")).toContain("ステージと git commit を別のコマンドで実行する");
    expect(hook("git status && git commit -m x")).toBe("");
  });
});

test("使い方が不正なら終了コード 2 になる", () => {
  expect.hasAssertions();
  withRepo(() => {
    expect(spawnSync("node", [CLI, "unknown"], { cwd: repo, encoding: "utf8" }).status).toBe(2);
  });
});

test("承認後でも複数のコミットやステージの変更を含む操作は拒否する", () => {
  expect.hasAssertions();
  withRepo(() => {
    stage("a.json", "{}\n");
    expect(approve().status).toBe(0);
    for (const command of [
      "git commit -m a && git add b && git commit -m b",
      "git commit -m a; git commit -m b",
      "git commit -m a && git add b",
      "if true; then git add .; git commit -m a; fi",
      "(git add . && git commit -m a)",
      "for f in a; do git add a; git commit -m a; done",
    ]) {
      expect(hook(command)).toContain('"permissionDecision":"deny"');
    }
  });
});

test("絶対パスや複合コマンド内のコミットも検査する", () => {
  expect.hasAssertions();
  withRepo(() => {
    stage("a.json", "{}\n");
    for (const command of ["/usr/bin/git commit", "time git commit", "{ git commit; }", "(git commit)"]) {
      expect(hook(command)).toContain('"permissionDecision":"deny"');
    }
  });
});

test("ヒアドキュメントとコメントの本文を無視し、後続のコミットを検査する", () => {
  expect.hasAssertions();
  withRepo(() => {
    stage("a.json", "{}\n");
    const script = "cat > f.sh <<'EOF'\n# It's a script\ngit add .\ngit commit -m a\nEOF\n";
    expect(hook(script)).toBe("");
    expect(hook("echo hello # don't commit")).toBe("");
    expect(hook(`${script}git commit -m b`)).toContain('"permissionDecision":"deny"');
  });
});

test("リダイレクトやオプションの値をパス指定と誤認しない", () => {
  expect.hasAssertions();
  withRepo(() => {
    stage("a.json", "{}\n");
    expect(approve().status).toBe(0);
    for (const args of [
      "-m a 2>&1 | tail -3",
      "-m a > /dev/null",
      "-m a # don't change",
      "-qm msg",
      "-vm msg",
      "-mdata",
      "--fixup HEAD~1",
      "-m a && git status",
    ]) {
      expect(hook(`git commit ${args}`)).toBe("");
    }
    expect(hook("git commit -qam msg")).toContain("-a は対象外");
    expect(hook("git commit -qm msg file")).toContain("パス指定");
  });
});
