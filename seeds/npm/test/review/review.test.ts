import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { expect, test } from "vitest";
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
const cliWith = (env: Record<string, string>, ...args: string[]) => {
  const result = spawnSync("node", [CLI, ...args], { cwd: repo, encoding: "utf8", env: { ...process.env, ...env } });
  return { status: result.status, stderr: result.stderr, stdout: result.stdout };
};
const cli = (...args: string[]) => cliWith({}, ...args);

// 本物の CLI の代わりに使うスタブ。標準入力のプロンプトから担当行を読み取り、モードに応じた答えを返す。
const STUB = [
  "#!/usr/bin/env node",
  'const fs = require("node:fs");',
  'const input = fs.readFileSync(0, "utf8");',
  String.raw`const marker = input.indexOf("\n## 入力\n");`,
  'const body = marker === -1 ? "" : input.slice(marker);',
  'let path = "";',
  "const assigned = [];",
  String.raw`for (const line of body.split("\n")) {`,
  "  const header = /^## (.+)$/.exec(line);",
  '  if (header && header[1] !== "入力") { path = header[1]; continue; }',
  String.raw`  const match = /^> +(\d+) \| /.exec(line);`,
  "  if (match) assigned.push([path, Number(match[1])]);",
  "}",
  'const mode = process.env.STUB_MODE || "code";',
  "let calls = 0;",
  "const state = process.env.STUB_STATE;",
  "if (state) {",
  '  calls = fs.existsSync(state) ? Number(fs.readFileSync(state, "utf8")) : 0;',
  "  fs.writeFileSync(state, String(calls + 1));",
  "}",
  'const markdown = input.includes("Markdown の変更に含まれる本文");',
  "const out = [];",
  "assigned.forEach(([p, n], index) => {",
  '  if (mode === "flaky" && calls === 0 && index === assigned.length - 1) return;',
  '  if (mode === "delete" && index === 0) out.push(p + ":" + n + " | " + (markdown ? "text" : "comment") + " | delete | 理由である");',
  '  else out.push(p + ":" + n + " | " + (markdown ? "other" : "code"));',
  "});",
  'process.stdout.write("分かりました。\\n```\\n" + out.join("\\n") + "\\n```\\n");',
  "",
].join("\n");
const promptFiles = (stdout: string) => [...stdout.matchAll(/"promptFile": "(?<path>[^"]+)"/gu)].map((match) => match.groups?.path ?? "");
const answerFileOf = (promptFile: string) => promptFile.replace(".prompt.md", ".answer.txt");

const withRepo = (body: () => void) => {
  repo = mkdtempSync(join(tmpdir(), "pre-commit-review-plan-"));
  try {
    git("init", "--quiet");
    git("config", "user.name", "test");
    git("config", "user.email", "test@example.com");
    stage("base.txt", "base\n");
    git("commit", "--quiet", "-m", "base");
    body();
  } finally {
    rmSync(repo, { force: true, recursive: true });
  }
};

// 1 件のまとまりを持つ計画を作り、答えのファイルのパスを返す。
const planOne = (text = "// 理由を説明する。\n// 別の理由を説明する。\n") => {
  stage("a.ts", text);
  const [promptFile = ""] = promptFiles(cli("plan").stdout);
  return answerFileOf(promptFile);
};

const installStub = (): string => {
  const stub = join(repo, "stub.cjs");
  writeFileSync(stub, STUB);
  chmodSync(stub, 0o755);
  return stub;
};

test("コメントの候補を含まない変更は、確認の対象にしない", () => {
  expect.hasAssertions();
  withRepo(() => {
    stage("a.ts", "const a = 1;\nconst b = 2;\n");
    const { stdout } = cli("plan");
    expect(stdout).toContain('"chunks": []');
    expect(stdout).toContain('"skipped": 0');
  });
});

test("Markdown は、コメントとは別のまとまりにして、本文用の指示で確認する", () => {
  expect.hasAssertions();
  withRepo(() => {
    stage("a.md", "# 見出し\n\n本文である。\n");
    stage("b.ts", "// 理由を説明する。\n");
    const [commentPrompt = "", markdownPrompt = ""] = promptFiles(cli("plan").stdout);
    expect(readFileSync(commentPrompt, "utf8")).toContain("コードの変更に含まれるコメント");
    expect(readFileSync(markdownPrompt, "utf8")).toContain("Markdown の変更に含まれる本文");
  });
});

test("コメントと Markdown の指示に、避けるワードの表を含める", () => {
  expect.hasAssertions();
  withRepo(() => {
    stage("a.md", "# 見出し\n\n本文である。\n");
    stage("b.ts", "// 理由を説明する。\n");
    for (const promptFile of promptFiles(cli("plan").stdout)) {
      const prompt = readFileSync(promptFile, "utf8");
      expect(prompt).toContain("| 避けるワード | 推奨するワード |");
      expect(prompt).not.toContain("{{ngWords}}");
    }
  });
});

test("Markdown の変更も、review で判定して成功する", () => {
  expect.hasAssertions();
  withRepo(() => {
    stage("a.md", "# 見出し\n\n本文である。\n");
    const { status, stdout } = cliWith({ BONSAI_REVIEW_COMMAND: installStub() }, "review");
    expect(status).toBe(0);
    expect(stdout).toContain("まとまり 001: OK");
  });
});

test("コメントの候補を含む変更は、担当行に印を付けた入力と、入力を含む指示のファイルを作る", () => {
  expect.hasAssertions();
  withRepo(() => {
    stage("a.ts", "// 理由を説明する。\nconst a = 1;\n");
    const [promptFile = ""] = promptFiles(cli("plan").stdout);
    const chunk = readFileSync(promptFile.replace(".prompt.md", ".txt"), "utf8");
    expect(chunk).toContain("## a.ts");
    expect(chunk).toContain(">     1 | // 理由を説明する。");
    expect(readFileSync(promptFile, "utf8")).toContain(">     1 | // 理由を説明する。");
  });
});

test("コメントの候補にならない行は、担当行にせず、文脈行として示す", () => {
  expect.hasAssertions();
  withRepo(() => {
    stage("a.ts", "const a = 1;\n\n// 理由を説明する。\nconst b = 2;\n");
    const [promptFile = ""] = promptFiles(cli("plan").stdout);
    const chunk = readFileSync(promptFile.replace(".prompt.md", ".txt"), "utf8");
    expect(chunk).toContain(">     3 | // 理由を説明する。");
    expect(chunk).toContain("     1 | const a = 1;");
    expect(chunk).not.toMatch(/^> +[124] \|/mu);
  });
});

test("追加行が 200 行を超えると、複数のまとまりに分け、前後の文脈行を付ける", () => {
  expect.hasAssertions();
  withRepo(() => {
    const lines = Array.from({ length: 450 }, (_, index) => `// コメント ${index + 1}`);
    stage("a.ts", `${lines.join("\n")}\n`);
    const files = promptFiles(cli("plan").stdout);
    expect(files).toHaveLength(3);
    const [, secondPrompt = ""] = files;
    const second = readFileSync(secondPrompt.replace(".prompt.md", ".txt"), "utf8");
    expect(second).toContain(">   201 | // コメント 201");
    expect(second).toContain("   151 | // コメント 151");
  });
});

test("小さい複数のファイルは、1 つのまとまりにまとめる", () => {
  expect.hasAssertions();
  withRepo(() => {
    stage("a.ts", "// 説明である。\n");
    stage("b.ts", "// 別の説明である。\n");
    expect(promptFiles(cli("plan").stdout)).toHaveLength(1);
  });
});

test("答えがすべての担当行を過不足なく含めば、verify は成功する", () => {
  expect.hasAssertions();
  withRepo(() => {
    const answer = planOne();
    writeFileSync(answer, "a.ts:1 | comment | keep\na.ts:2 | code\n");
    const { status, stdout } = cli("verify");
    expect(status).toBe(0);
    expect(stdout).toContain("まとまり 001: OK");
  });
});

test("答えのファイルがなければ、verify は失敗する", () => {
  expect.hasAssertions();
  withRepo(() => {
    planOne();
    expect(cli("verify").status).toBe(1);
  });
});

test("答えに抜けた担当行があれば、verify は失敗して行を示す", () => {
  expect.hasAssertions();
  withRepo(() => {
    writeFileSync(planOne(), "a.ts:1 | comment | keep\n");
    const { status, stdout } = cli("verify");
    expect(status).toBe(1);
    expect(stdout).toContain("答えにない担当行 2");
  });
});

test("答えが重複した行を含めば、verify は失敗する", () => {
  expect.hasAssertions();
  withRepo(() => {
    writeFileSync(planOne(), "a.ts:1-2 | code\na.ts:2 | code\n");
    const { status, stdout } = cli("verify");
    expect(status).toBe(1);
    expect(stdout).toContain("答えが重複した行 2");
  });
});

test("答えに担当行でない行が含まれていても、担当行がそろっていれば verify は成功する", () => {
  expect.hasAssertions();
  withRepo(() => {
    writeFileSync(planOne(), "a.ts:1-9 | code\n");
    expect(cli("verify").status).toBe(0);
  });
});

test("書式の誤りや、理由のない delete があれば、verify は失敗する", () => {
  expect.hasAssertions();
  withRepo(() => {
    writeFileSync(planOne(), "a.ts:1 | comment | delete\na.ts:2 | 不明な書式\n");
    const { status, stdout } = cli("verify");
    expect(status).toBe(1);
    expect(stdout).toContain("delete に理由がない");
    expect(stdout).toContain("書式が不正");
  });
});

test("verify は delete と rewrite の指摘をまとめて表示する", () => {
  expect.hasAssertions();
  withRepo(() => {
    writeFileSync(planOne(), "a.ts:1 | comment | delete | コードから分かる内容である\na.ts:2 | code\n");
    const { status, stdout } = cli("verify");
    expect(status).toBe(0);
    expect(stdout).toContain("a.ts:1-1 delete コードから分かる内容である");
  });
});

test("コメントの確認が完了していないと、approve は失敗する", () => {
  expect.hasAssertions();
  withRepo(() => {
    stage("a.ts", "// 理由を説明する。\nconst a = 1;\n");
    const { status, stderr } = cli("approve", SESSION);
    expect(status).toBe(1);
    expect(stderr).toContain("コメントの確認が完了していない");
  });
});

test("verify が成功したあとは、approve が成功する", () => {
  expect.hasAssertions();
  withRepo(() => {
    writeFileSync(planOne(), "a.ts:1 | comment | keep\na.ts:2 | code\n");
    cli("verify");
    expect(cli("approve", SESSION).status).toBe(0);
  });
});

test("verify が失敗したままでは、approve は失敗する", () => {
  expect.hasAssertions();
  withRepo(() => {
    writeFileSync(planOne(), "a.ts:1 | comment | keep\n");
    cli("verify");
    expect(cli("approve", SESSION).status).toBe(1);
  });
});

test("以前のコミットで作った計画は、次のコミットの approve に使えない", () => {
  expect.hasAssertions();
  withRepo(() => {
    writeFileSync(planOne(), "a.ts:1 | comment | keep\na.ts:2 | code\n");
    cli("verify");
    git("commit", "--quiet", "-m", "first");
    stage("b.ts", "// 別の説明である。\n");
    expect(cli("approve", SESSION).status).toBe(1);
  });
});

test("コメントの候補がない変更は、計画なしで approve できる", () => {
  expect.hasAssertions();
  withRepo(() => {
    stage("a.ts", "const a = 1;\n");
    expect(cli("approve", SESSION).status).toBe(0);
  });
});

test("review は、まとまりごとに別のプロセスで判定させ、答えを検査して成功する", () => {
  expect.hasAssertions();
  withRepo(() => {
    stage("a.ts", "// 理由を説明する。\nconst a = 1;\n");
    const { status, stdout } = cliWith({ BONSAI_REVIEW_COMMAND: installStub() }, "review");
    expect(status).toBe(0);
    expect(stdout).toContain("まとまり 001: OK");
    expect(cli("approve", SESSION).status).toBe(0);
  });
});

test("review は、delete と rewrite の指摘を出力する", () => {
  expect.hasAssertions();
  withRepo(() => {
    stage("a.ts", "// 理由を説明する。\nconst a = 1;\n");
    const { status, stdout } = cliWith(
      { BONSAI_REVIEW_COMMAND: installStub(), STUB_MODE: "delete" },
      "review",
    );
    expect(status).toBe(0);
    expect(stdout).toContain("a.ts:1-1 delete 理由である");
  });
});

test("review は、答えに漏れがあったまとまりを、1 回やり直す", () => {
  expect.hasAssertions();
  withRepo(() => {
    stage("a.ts", "// 理由を説明する。\nconst a = 1;\n");
    const state = join(repo, "state");
    const { status, stdout } = cliWith(
      { BONSAI_REVIEW_COMMAND: installStub(), STUB_MODE: "flaky", STUB_STATE: state },
      "review",
    );
    expect(status).toBe(0);
    expect(stdout).toContain("まとまり 001: OK");
    expect(readFileSync(state, "utf8")).toBe("2");
  });
});

test("判定の実行に失敗すると、review は失敗して理由を示し、approve も失敗する", () => {
  expect.hasAssertions();
  withRepo(() => {
    stage("a.ts", "// 理由を説明する。\nconst a = 1;\n");
    const { status, stdout } = cliWith(
      { BONSAI_REVIEW_COMMAND: join(repo, "missing-command") },
      "review",
    );
    expect(status).toBe(1);
    expect(stdout).toContain("実行に失敗した");
    expect(cli("approve", SESSION).status).toBe(1);
  });
});

test("コメントの候補がない変更では、review は何も判定させずに成功する", () => {
  expect.hasAssertions();
  withRepo(() => {
    stage("a.ts", "const a = 1;\n");
    expect(cli("review").status).toBe(0);
  });
});

test("コメントのまとまりで、本文用の分類を答えると、verify は失敗する", () => {
  expect.hasAssertions();
  withRepo(() => {
    writeFileSync(planOne(), "a.ts:1 | text | keep\na.ts:2 | code\n");
    const { status, stdout } = cli("verify");
    expect(status).toBe(1);
    expect(stdout).toContain("この種類では使えない分類");
  });
});

test("Markdown のまとまりで、コメント用の分類を答えると、verify は失敗する", () => {
  expect.hasAssertions();
  withRepo(() => {
    stage("a.md", "# 見出し\n\n本文である。\n");
    const [promptFile = ""] = promptFiles(cli("plan").stdout);
    writeFileSync(answerFileOf(promptFile), "a.md:1-3 | comment | keep\n");
    const { status, stdout } = cli("verify");
    expect(status).toBe(1);
    expect(stdout).toContain("この種類では使えない分類");
  });
});

test("判定を付ける分類以外に判定を付けると、verify は失敗する", () => {
  expect.hasAssertions();
  withRepo(() => {
    writeFileSync(planOne(), "a.ts:1 | comment | keep\na.ts:2 | code | keep\n");
    const { status, stdout } = cli("verify");
    expect(status).toBe(1);
    expect(stdout).toContain("判定を付けられるのは comment だけ");
  });
});

test("HEAD が同じでも検証後にステージ済みの内容が変われば承認できない", () => {
  expect.hasAssertions();
  withRepo(() => {
    writeFileSync(planOne(), "a.ts:1-2 | comment | keep\n");
    expect(cli("verify").status).toBe(0);
    stage("new.md", "New text.\n");
    expect(cli("approve", SESSION).status).toBe(1);
    expect(cli("verify").status).toBe(1);
  });
});

test("サブモジュールの参照先を本文として読み込まない", () => {
  expect.hasAssertions();
  withRepo(() => {
    git("update-index", "--add", "--cacheinfo", "160000,1111111111111111111111111111111111111111,deps/lib");
    expect(cli("plan").status).toBe(0);
    expect(cli("approve", SESSION).status).toBe(0);
  });
});

test("検証時に行番号の範囲を確認し、担当行だけを照合する", () => {
  expect.hasAssertions();
  withRepo(() => {
    const answer = planOne();
    for (const range of ["0-2", "1-9007199254740992"]) {
      writeFileSync(answer, `a.ts:${range} | comment | keep\n`);
      expect(cli("verify").stdout).toContain("行番号が不正");
    }
    writeFileSync(answer, "a.ts:1-9007199254740991 | comment | keep\n");
    expect(cli("verify").status).toBe(0);
  });
});

test("merge では、取り込むブランチだけで追加されたコメントを確認の対象にしない", () => {
  expect.hasAssertions();
  withRepo(() => {
    git("switch", "--quiet", "-c", "other");
    stage("a.ts", "// 相手の理由を説明する。\nconst a = 1;\n");
    git("commit", "--quiet", "-m", "other");
    git("switch", "--quiet", "-");
    stage("b.ts", "const b = 1;\n");
    git("commit", "--quiet", "-m", "ours");
    git("merge", "--quiet", "--no-commit", "--no-ff", "other");
    expect(cli("plan").stdout).toContain('"chunks": []');
    expect(cli("approve", SESSION).status).toBe(0);
  });
});

test("merge では、どの親にもない行だけを担当行にする", () => {
  expect.hasAssertions();
  withRepo(() => {
    stage("a.ts", "const a = 1;\n");
    git("commit", "--quiet", "-m", "first");
    git("switch", "--quiet", "-c", "other");
    stage("a.ts", "// 相手の理由を説明する。\nconst a = 2;\n");
    git("commit", "--quiet", "-m", "other");
    git("switch", "--quiet", "-");
    stage("a.ts", "const a = 3;\n");
    git("commit", "--quiet", "-m", "ours");
    git("merge", "--quiet", "other");
    stage("a.ts", "// 相手の理由を説明する。\n// 解消の理由を説明する。\nconst a = 3;\n");
    const [promptFile = ""] = promptFiles(cli("plan").stdout);
    const chunk = readFileSync(promptFile.replace(".prompt.md", ".txt"), "utf8");
    expect(chunk).toContain(">     2 | // 解消の理由を説明する。");
    expect(chunk).toContain("      1 | // 相手の理由を説明する。");
  });
});
