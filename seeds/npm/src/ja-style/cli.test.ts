import { expect, test } from "vitest";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";

const CLI = join(import.meta.dirname, "../cli/index.ts");

let repo = "";

const git = (...args: string[]) => {
  spawnSync("git", ["-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", ...args], { cwd: repo });
};
const cli = (...args: string[]) => {
  const result = spawnSync("node", [CLI, "ja-style", ...args], { cwd: repo, encoding: "utf8" });
  return { status: result.status, stderr: result.stderr };
};
const put = (file: string, text: string) => {
  writeFileSync(join(repo, file), text);
};
const read = (file: string) => readFileSync(join(repo, file), "utf8");
const commit = (file: string, text: string) => {
  put(file, text);
  git("add", file);
  git("commit", "--quiet", "-m", "commit");
};

const REPORT = /:(?<line>\d+):\d+: .*\[(?<rule>[a-z-]+)\]$/u;

const reportsOf = (stderr: string) => {
  const reports: [number, string][] = [];
  for (const report of stderr.split("\n")) {
    const matched = REPORT.exec(report);
    if (matched?.groups?.line !== undefined && matched.groups.rule !== undefined) {
      reports.push([Number(matched.groups.line), matched.groups.rule]);
    }
  }
  return reports;
};

// 未追跡のファイルは全行が検査の対象になる。
const found = (file: string, text: string) => {
  put(file, text);
  return reportsOf(cli("check", file).stderr);
};
const rules = (text: string) => found("a.md", text).map(([, rule]) => rule);
const fixed = (file: string, text: string) => {
  put(file, text);
  cli("fix", file);
  return read(file);
};
const pair = (line: number, rule: string): [number, string] => [line, rule];

const withRepo = (body: () => void) => {
  repo = mkdtempSync(join(tmpdir(), "ja-style-"));
  try {
    git("init", "--quiet");
    git("config", "user.name", "test");
    git("config", "user.email", "test@example.com");
    body();
  } finally {
    rmSync(repo, { force: true, recursive: true });
  }
};

test("違反のない文書は終了コード 0 で通る", () => {
  expect.hasAssertions();
  withRepo(() => {
    put("a.md", "ユーザーの name を取得する。\n");
    expect(cli("check", "a.md")).toStrictEqual({ status: 0, stderr: "" });
  });
});

test("違反があれば、位置と規則名を標準エラーに出して終了コード 1 になる", () => {
  expect.hasAssertions();
  withRepo(() => {
    put("a.md", "ok\n全角（a）\n");
    const { status, stderr } = cli("check", "a.md");
    expect(status).toBe(1);
    expect(stderr).toContain("a.md:2:");
    expect(stderr).toContain("[fullwidth-paren]");
  });
});

test("複数のファイルを渡すと、すべて検査し、1 つでも違反があれば終了コード 1 になる", () => {
  expect.hasAssertions();
  withRepo(() => {
    put("a.md", "全角（a）\n");
    put("b.md", "問題ない。\n");
    put("c.md", "全角（c）\n");
    const { status, stderr } = cli("check", "a.md", "b.md", "c.md");
    expect(status).toBe(1);
    expect(stderr).toContain("a.md:1:");
    expect(stderr).not.toContain("b.md");
    expect(stderr).toContain("c.md:1:");
  });
});

test("check はファイルを書き換えない", () => {
  expect.hasAssertions();
  withRepo(() => {
    put("a.md", "全角（a）\n");
    cli("check", "a.md");
    expect(read("a.md")).toBe("全角（a）\n");
  });
});

test("fix で直せる違反がすべて直れば、終了コード 0 になる", () => {
  expect.hasAssertions();
  withRepo(() => {
    put("a.md", "全角（a）\n");
    expect(cli("fix", "a.md").status).toBe(0);
    expect(cli("check", "a.md").status).toBe(0);
  });
});

test("fix で直せない違反が残ると、終了コード 1 になる", () => {
  expect.hasAssertions();
  withRepo(() => {
    put("a.md", "全角（a）です。\n");
    const { status, stderr } = cli("fix", "a.md");
    expect(status).toBe(1);
    expect(stderr).toContain("[desumasu]");
    expect(read("a.md")).not.toContain("（");
  });
});

test("コマンドが不正なら使い方を出して終了コード 2 になる", () => {
  expect.hasAssertions();
  withRepo(() => {
    const { status, stderr } = cli("lint");
    expect(status).toBe(2);
    expect(stderr).toContain("使い方");
  });
});

test("存在しないファイルや不正なオプションを指定すると終了コード 2 を返す", () => {
  expect.hasAssertions();
  withRepo(() => {
    expect(cli("check", "missing.md").status).toBe(2);
    const unknown = cli("check", "--unknown");
    expect(unknown.status).toBe(2);
    expect(unknown.stderr).toContain("使い方");
    expect(cli("check", "--all", "--base", "HEAD", "a.md").status).toBe(2);
    expect(cli("--help").status).toBe(0);
    expect(cli("check", "--base").status).toBe(2);
    expect(cli("check").status).toBe(2);
    expect(cli("fix", "--staged").stderr).toContain("bonsai ja-style check --staged");
    put("-example.md", "本文。");
    expect(cli("check", "--", "-example.md").status).toBe(0);
  });
});

test("全角かっこを検出する", () => {
  expect.hasAssertions();
  withRepo(() => {
    expect(rules("名前（name）を取得する。")).toStrictEqual(["fullwidth-paren", "fullwidth-paren"]);
  });
});

test("全角かっこを、半角かっこと前後のスペースに直す", () => {
  expect.hasAssertions();
  withRepo(() => {
    expect(fixed("a.md", "名前（name）を取得する。\n")).toBe("名前 (name) を取得する。\n");
    expect(fixed("a.md", "（日本語）\n")).toBe("(日本語)\n");
  });
});

test("全角スペースを検出する", () => {
  expect.hasAssertions();
  withRepo(() => {
    expect(rules("日本語　English")).toStrictEqual(["fullwidth-space", "space-between"]);
  });
});

test("全角スペースを半角スペースに直す", () => {
  expect.hasAssertions();
  withRepo(() => {
    expect(fixed("a.md", "English　日本語\n")).toBe("English 日本語\n");
  });
});

test("半角英数字と日本語の間にスペースがなければ検出する", () => {
  expect.hasAssertions();
  withRepo(() => {
    expect(rules("english日本語")).toStrictEqual(["space-between"]);
    expect(rules("日本語english")).toStrictEqual(["space-between"]);
  });
});

test("半角英数字と日本語の間のスペースが半角 1 つでなければ検出する", () => {
  expect.hasAssertions();
  withRepo(() => {
    expect(rules("ユーザーの  name を取得する。")).toStrictEqual(["space-between"]);
  });
});

test("半角英数字と日本語の間を、半角スペース 1 つに直す", () => {
  expect.hasAssertions();
  withRepo(() => {
    expect(fixed("a.md", "ユーザーのnameを取得する。\n")).toBe("ユーザーの name を取得する。\n");
    expect(fixed("a.md", "公開から10日以上\n")).toBe("公開から 10 日以上\n");
    expect(fixed("a.md", "ユーザーの  name  を取得する。\n")).toBe("ユーザーの name を取得する。\n");
  });
});

test("句読点の前後、かっこの内側、行頭と行末にはスペースを要求しない", () => {
  expect.hasAssertions();
  withRepo(() => {
    expect(rules("日本語、english")).toStrictEqual([]);
    expect(rules("english、日本語")).toStrictEqual([]);
    expect(rules("ユーザーの名前 (name) を取得する。")).toStrictEqual([]);
    expect(rules("(日本語)")).toStrictEqual([]);
  });
});

test("太字の内側にはスペースを要求しない", () => {
  expect.hasAssertions();
  withRepo(() => {
    expect(rules("Issue の **完了条件** を確認する。")).toStrictEqual([]);
  });
});

test("太字の前後に半角スペースを入れる", () => {
  expect.hasAssertions();
  withRepo(() => {
    expect(fixed("a.md", "Issueの**完了条件**を確認する。\n")).toBe("Issue の **完了条件** を確認する。\n");
  });
});

test("インラインコードの内側は検査しない", () => {
  expect.hasAssertions();
  withRepo(() => {
    expect(rules("`日本語name` を使う。")).toStrictEqual([]);
  });
});

test("インラインコードを半角文字として扱い、前後に半角スペースを入れる", () => {
  expect.hasAssertions();
  withRepo(() => {
    expect(fixed("a.md", "`name`を使う。\n")).toBe("`name` を使う。\n");
  });
});

test("リンク先の内側は検査しない", () => {
  expect.hasAssertions();
  withRepo(() => {
    expect(rules("[詳細](https://example.com/日本語) を参照する。")).toStrictEqual([]);
  });
});

test("URL の内側は検査しない", () => {
  expect.hasAssertions();
  withRepo(() => {
    expect(rules("https://example.com/日本語を参照する。")).toStrictEqual([]);
  });
});

test("文末の敬体を検出する", () => {
  expect.hasAssertions();
  withRepo(() => {
    expect(rules("値を取得します。")).toStrictEqual(["desumasu"]);
    expect(rules("値は 1 です。")).toStrictEqual(["desumasu"]);
    expect(rules("取得できませんでした。")).toStrictEqual(["desumasu"]);
    expect(rules("取得できません。")).toStrictEqual(["desumasu"]);
  });
});

test("文中で敬体に接続する表現を検出する", () => {
  expect.hasAssertions();
  withRepo(() => {
    expect(rules("値は 1 ですが、使わない。")).toStrictEqual(["desumasu"]);
  });
});

test("かぎかっこの中の敬体も検出する", () => {
  expect.hasAssertions();
  withRepo(() => {
    expect(rules("「見つかりませんでした」と出す。")).toStrictEqual(["desumasu"]);
  });
});

test("常体は検出しない", () => {
  expect.hasAssertions();
  withRepo(() => {
    expect(rules("値を取得する。")).toStrictEqual([]);
  });
});

test("インラインコードの中の敬体は検出しない", () => {
  expect.hasAssertions();
  withRepo(() => {
    expect(rules("`です。` を含む文字列を返す。")).toStrictEqual([]);
  });
});

test("2 文以上の文章で、末尾の文に句点がなければ検出する", () => {
  expect.hasAssertions();
  withRepo(() => {
    expect(rules("値を取得する。結果を返す")).toStrictEqual(["final-period"]);
    expect(rules("値を取得する。結果を返す。")).toStrictEqual([]);
  });
});

test("2 文以上の文章の末尾に、句点を付ける", () => {
  expect.hasAssertions();
  withRepo(() => {
    expect(fixed("a.md", "値を取得する。結果を返す\n")).toBe("値を取得する。結果を返す。\n");
  });
});

test("1 文だけの文章は、句点がなくてよい", () => {
  expect.hasAssertions();
  withRepo(() => {
    expect(rules("値を取得して結果を返す")).toStrictEqual([]);
  });
});

test("末尾がコードやコロンの文章には、句点を要求しない", () => {
  expect.hasAssertions();
  withRepo(() => {
    expect(rules("値を取得する。次のとおり:")).toStrictEqual([]);
    expect(rules("値を取得する。`code`")).toStrictEqual([]);
  });
});

test("かっこの中の句点は、文の終わりとみなさない", () => {
  expect.hasAssertions();
  withRepo(() => {
    expect(rules("値を取得する (補足である。例外もある)")).toStrictEqual([]);
    expect(rules("値を取得する (補足である。例外もある)。結果を返す")).toStrictEqual(["final-period"]);
    expect(rules("値を取得する。「理由である。」")).toStrictEqual([]);
  });
});

test("複数行にまたがる段落の句点は、段落の最終行に付ける", () => {
  expect.hasAssertions();
  withRepo(() => {
    expect(fixed("a.md", "1 文目である。\n2 文目である\n")).toBe("1 文目である。\n2 文目である。\n");
  });
});

test("見出しは句点の規則の対象にしない", () => {
  expect.hasAssertions();
  withRepo(() => {
    expect(rules("# 見出しである。補足\n")).toStrictEqual([]);
  });
});

test("段落、リストの項目、表のセルを、それぞれ 1 つの文章として句点を付ける", () => {
  expect.hasAssertions();
  withRepo(() => {
    const source = [
      "# 見出し",
      "",
      "1 文目である。2 文目である",
      "",
      "- 1 文目である。2 文目である",
      "",
      "| 項目 | 説明 |",
      "| --- | --- |",
      "| a | 1 文目である。2 文目である |",
    ].join("\n");
    expect(fixed("a.md", source)).toBe(
      [
        "# 見出し",
        "",
        "1 文目である。2 文目である。",
        "",
        "- 1 文目である。2 文目である。",
        "",
        "| 項目 | 説明 |",
        "| --- | --- |",
        "| a | 1 文目である。2 文目である。 |",
      ].join("\n"),
    );
  });
});

test("リストの中に 2 文以上の項目があれば、1 文の項目にも「。」を付ける", () => {
  expect.hasAssertions();
  withRepo(() => {
    const source = "- 1 文目である。2 文目である。\n- 1 文だけである\n- 別の項目である\n";
    expect(found("a.md", source)).toStrictEqual([pair(2, "final-period"), pair(3, "final-period")]);
    expect(fixed("a.md", source)).toBe("- 1 文目である。2 文目である。\n- 1 文だけである。\n- 別の項目である。\n");
  });
});

test("リストの項目が 1 文だけなら、「。」の有無がそろっていればよい", () => {
  expect.hasAssertions();
  withRepo(() => {
    expect(found("a.md", "- 項目である\n- 別の項目である\n")).toStrictEqual([]);
    expect(found("a.md", "- 項目である。\n- 別の項目である。\n")).toStrictEqual([]);
  });
});

test("リストの中で「。」の有無が混在していれば、付ける側にそろえる", () => {
  expect.hasAssertions();
  withRepo(() => {
    const source = "- 項目である。\n- 別の項目である\n- 3 つ目である。\n";
    expect(found("a.md", source)).toStrictEqual([pair(2, "final-period")]);
    expect(fixed("a.md", source)).toBe("- 項目である。\n- 別の項目である。\n- 3 つ目である。\n");
  });
});

test("段落で区切られたリストと、字下げの深さが違うリストは、別のリストとして扱う", () => {
  expect.hasAssertions();
  withRepo(() => {
    expect(found("a.md", "- 項目である。\n\n本文である\n\n- 別の項目である\n")).toStrictEqual([]);
    expect(found("a.md", "- 親である。\n  - 子である\n  - 別の子である\n")).toStrictEqual([]);
  });
});

test("末尾がコロンやコードだけの項目は、「。」をそろえる対象にしない", () => {
  expect.hasAssertions();
  withRepo(() => {
    expect(found("a.md", "- 1 文目である。2 文目である。\n- 次のとおり:\n- `code`\n")).toStrictEqual([]);
  });
});

test("表は列ごとに「。」をそろえ、先頭の見出し行は対象にしない", () => {
  expect.hasAssertions();
  withRepo(() => {
    const source = [
      "| 項目 | 説明 |",
      "| --- | --- |",
      "| a | 1 文目である。2 文目である。 |",
      "| b | 1 文だけである |",
      "| c | 別の説明である |",
    ].join("\n");
    expect(found("a.md", source)).toStrictEqual([pair(4, "final-period"), pair(5, "final-period")]);
    expect(fixed("a.md", source)).toBe(
      [
        "| 項目 | 説明 |",
        "| --- | --- |",
        "| a | 1 文目である。2 文目である。 |",
        "| b | 1 文だけである。 |",
        "| c | 別の説明である。 |",
      ].join("\n"),
    );
  });
});

test("句点の挿入と、スペースの修正を、同じ行に行う", () => {
  expect.hasAssertions();
  withRepo(() => {
    const table = "| 項目 | 説明 |\n| --- | --- |\n| a | 1文目である。2文目はnameを返す |\n";
    expect(fixed("a.md", table)).toBe("| 項目 | 説明 |\n| --- | --- |\n| a | 1 文目である。2 文目は name を返す。 |\n");
    expect(fixed("a.ts", "// 理由をnameで説明する。\n// 続きを説明する\n")).toBe(
      "// 理由を name で説明する。\n// 続きを説明する。\n",
    );
  });
});

test("Markdown のコードブロックと front matter は検査しない", () => {
  expect.hasAssertions();
  withRepo(() => {
    const source = ["---", "title: 全角（かっこ）", "---", "", "```ts", "const a = 'です。';", "```", "", "本文（a）"].join("\n");
    expect(found("a.md", source)).toStrictEqual([pair(9, "fullwidth-paren"), pair(9, "fullwidth-paren")]);
  });
});

test("閉じていない front matter は、本文として検査する", () => {
  expect.hasAssertions();
  withRepo(() => {
    expect(found("a.md", "---\n本文（a）\n")).toStrictEqual([pair(2, "fullwidth-paren"), pair(2, "fullwidth-paren")]);
  });
});

test("Markdown の引用の本文を検査する", () => {
  expect.hasAssertions();
  withRepo(() => {
    expect(found("a.md", "> 引用（a）\n")).toStrictEqual([pair(1, "fullwidth-paren"), pair(1, "fullwidth-paren")]);
  });
});

test("Markdown の `<` で始まる行は検査しない", () => {
  expect.hasAssertions();
  withRepo(() => {
    expect(found("a.md", "<p>全角（a）</p>\n")).toStrictEqual([]);
  });
});

test("ja-style-ignore を含む行と、その直前の ja-style-ignore-next-line の次の行は検査しない", () => {
  expect.hasAssertions();
  withRepo(() => {
    const source = ["本文（a） <!-- ja-style-ignore -->", "<!-- ja-style-ignore-next-line -->", "本文（b）", "本文（c）"].join("\n");
    expect(found("a.md", source).map(([line]) => line)).toStrictEqual([4, 4]);
  });
});

test("ja-style-ignore を含む行の文章は、句点も要求しない", () => {
  expect.hasAssertions();
  withRepo(() => {
    expect(found("a.md", "1 文目である。2 文目である <!-- ja-style-ignore -->\n")).toStrictEqual([]);
  });
});

test("TypeScript の行コメントとブロックコメントを検査し、文字列の中の // は無視する", () => {
  expect.hasAssertions();
  withRepo(() => {
    const source = [
      "const url = 'http://例（a）.com'; // 取得するname",
      "// 1 行目のコメントです。",
      "/**",
      " * 全角（かっこ）を含む",
      " */",
      "const s = `// コメントではない（x）`;",
    ].join("\n");
    expect(found("a.ts", source)).toStrictEqual([
      pair(1, "space-between"),
      pair(2, "desumasu"),
      pair(4, "fullwidth-paren"),
      pair(4, "fullwidth-paren"),
    ]);
  });
});

test("正規表現内の引用符は無視し、後続のコメントだけを校正する", () => {
  expect.hasAssertions();
  withRepo(() => {
    const source = [
      'const re = /"/; // APIを使う',
      'const pattern = /"/; const text = "// APIを使う";',
      "const single = /'/; // APIを使う",
      String.raw`const escaped = /a\/["/]/g; // APIを使う`,
      'const matches = (value) => /["]/.test(value); // APIを使う',
    ].join("\n");
    expect(found("a.ts", source)).toStrictEqual([1, 3, 4, 5].map((line) => pair(line, "space-between")));
    expect(fixed("a.ts", source)).toBe(source.replaceAll("; // APIを使う", "; // API を使う"));
  });
});

test("除算の後に続くコメントを校正する", () => {
  expect.hasAssertions();
  withRepo(() => {
    const source = "const ratio = total / count; // APIの利用率";
    expect(fixed("a.js", source)).toBe("const ratio = total / count; // API の利用率");
  });
});

test("連続する行コメントは 1 つの文章として句点を判定する", () => {
  expect.hasAssertions();
  withRepo(() => {
    const source = "// 理由を説明する。\n// 続きを説明する\nconst a = 1;\n";
    expect(found("a.ts", source)).toStrictEqual([pair(2, "final-period")]);
    expect(fixed("a.ts", source)).toBe("// 理由を説明する。\n// 続きを説明する。\nconst a = 1;\n");
  });
});

test("コードの後ろに付いたコメントは、直前の行コメントと同じ文章にしない", () => {
  expect.hasAssertions();
  withRepo(() => {
    expect(found("a.ts", "// 理由を説明する。\nconst a = 1; // 続き\n")).toStrictEqual([]);
  });
});

test("TypeScript の describe、it、test のテスト名を検査する", () => {
  expect.hasAssertions();
  withRepo(() => {
    const source = [
      'describe("値を取得します", () => {',
      '  it("nameを返す", () => {});',
      "  test.each([1, 2])('全角（a）', () => {});",
      '  it.skip("問題ない", () => {});',
      '  console.log("名前（a）");',
      "});",
    ].join("\n");
    expect(found("a.test.ts", source)).toStrictEqual([
      pair(1, "desumasu"),
      pair(2, "space-between"),
      pair(3, "fullwidth-paren"),
      pair(3, "fullwidth-paren"),
    ]);
  });
});

test("正規表現の test メソッドの引数を校正対象から除外する", () => {
  expect.hasAssertions();
  withRepo(() => {
    const source = '/^東京1$/.test("東京1");\n';
    put("a.js", source);
    expect(cli("check", "a.js")).toStrictEqual({ status: 0, stderr: "" });
    expect(fixed("a.js", source)).toBe(source);
  });
});

test("文字列に含まれるコード例をテスト名と誤認しない", () => {
  expect.hasAssertions();
  withRepo(() => {
    const source = 'const example = `test("東京1")`;';
    expect(found("a.ts", source)).toStrictEqual([]);
    expect(fixed("a.ts", source)).toBe(source);
  });
});

test("テスト名だけを修正し、テスト内の正規表現に渡す文字列を保つ", () => {
  expect.hasAssertions();
  withRepo(() => {
    const body = '() => expect(/^東京1$/.test("東京1")).toBe(true)';
    const source = `test("東京1を照合する", ${body});`;
    expect(found("a.test.ts", source)).toStrictEqual([pair(1, "space-between"), pair(1, "space-between")]);
    expect(fixed("a.test.ts", source)).toBe(`test("東京 1 を照合する", ${body});`);
  });
});

test("Go のコメントと t.Run のテスト名を検査し、バッククォートの文字列は無視する", () => {
  expect.hasAssertions();
  withRepo(() => {
    const source = [
      "// 値を返します。",
      'func f() { t.Run("値を返すname", func(t *testing.T) {}) }',
      "var raw = `// 文字列（a）`",
    ].join("\n");
    expect(found("a_test.go", source)).toStrictEqual([pair(1, "desumasu"), pair(2, "space-between")]);
  });
});

test("Go のテーブル駆動テストの name フィールドは _test.go のときだけ検査する", () => {
  expect.hasAssertions();
  withRepo(() => {
    const source = '{name: "値を返すname"},\n\tname: "もう一つname",\n';
    expect(found("a.go", source)).toHaveLength(0);
    expect(found("a_test.go", source)).toHaveLength(1);
  });
});

test("Rust のコメントを検査し、ライフタイムと文字リテラルを文字列と誤認しない", () => {
  expect.hasAssertions();
  withRepo(() => {
    const source = [
      "fn f<'a>(x: &'a str) -> char { 'x' } // 値を返すname",
      'let s = r#"// 文字列（a）"#;',
      "/// 説明（a）",
    ].join("\n");
    const reports = found("a.rs", source);
    expect(reports[0]).toStrictEqual(pair(1, "space-between"));
    expect(reports).toContainEqual(pair(3, "fullwidth-paren"));
    expect(reports.map(([line]) => line)).not.toContain(2);
  });
});

test("Python の # コメントを検査し、文字列と docstring の中の # は無視する", () => {
  expect.hasAssertions();
  withRepo(() => {
    const source = ['x = "# 全角（a）"', "y = 1  # 値を取得するname", '"""', "# docstring の中（a）", '"""'].join("\n");
    expect(found("a.py", source)).toStrictEqual([pair(2, "space-between")]);
  });
});

test("YAML の # コメントを検査する", () => {
  expect.hasAssertions();
  withRepo(() => {
    const source = ["# 値を返します。", "key: value # コメントname"].join("\n");
    expect(found("a.yml", source)).toStrictEqual([pair(1, "desumasu"), pair(2, "space-between")]);
  });
});

test("SQL のコメントを検査し、文字列の中の -- は無視する", () => {
  expect.hasAssertions();
  withRepo(() => {
    const sql = ["-- 値を返すname", "select '-- 全角（a）' as x; /* 説明（b） */"].join("\n");
    expect(found("a.sql", sql)).toStrictEqual([
      pair(1, "space-between"),
      pair(2, "fullwidth-paren"),
      pair(2, "fullwidth-paren"),
    ]);
  });
});

test("CSS は /* */ だけをコメントとして扱い、url の中の // を行コメントにしない", () => {
  expect.hasAssertions();
  withRepo(() => {
    const css = "a { background: url(http://x.test/a（b）); } /* 値を返すname */";
    expect(found("a.css", css)).toStrictEqual([pair(1, "space-between")]);
  });
});

test("HTML のコメントを複数行にわたって検査し、本文は検査しない", () => {
  expect.hasAssertions();
  withRepo(() => {
    const html = ["<p>本文（a）</p>", "<!-- 値を返すname", "  次の行（b） -->"].join("\n");
    expect(found("a.html", html)).toStrictEqual([
      pair(2, "space-between"),
      pair(3, "fullwidth-paren"),
      pair(3, "fullwidth-paren"),
    ]);
  });
});

test("ファイル名で形式が決まるファイルの # コメントを検査する", () => {
  expect.hasAssertions();
  withRepo(() => {
    const source = "# 値を返すname\nFROM node";
    expect(found("Dockerfile", source)).toStrictEqual([pair(1, "space-between")]);
    expect(found("Dockerfile.dev", source)).toStrictEqual([pair(1, "space-between")]);
    expect(found(".gitignore", source)).toStrictEqual([pair(1, "space-between")]);
  });
});

test(".txt は Markdown と同じく本文として検査する", () => {
  expect.hasAssertions();
  withRepo(() => {
    expect(found("notes.txt", "全角（a）")).toStrictEqual([pair(1, "fullwidth-paren"), pair(1, "fullwidth-paren")]);
  });
});

test(".json5 は // コメントを検査する", () => {
  expect.hasAssertions();
  withRepo(() => {
    expect(found("a.json5", "// 値を返すname\n{}")).toStrictEqual([pair(1, "space-between")]);
  });
});

test("コメントを持たない形式と未知の形式は対象にしない", () => {
  expect.hasAssertions();
  withRepo(() => {
    expect(found("package.json", '{"a": "全角（a）"}')).toStrictEqual([]);
    expect(found("logo.png", "全角（a）")).toStrictEqual([]);
    expect(found("LICENSE", "全角（a）")).toStrictEqual([]);
  });
});

test("生成物はファイル名か先頭の印で判定し、検査しない", () => {
  expect.hasAssertions();
  withRepo(() => {
    expect(found("api.gen.ts", "// 全角（a）")).toStrictEqual([]);
    expect(found("generated.ts", "// 全角（a）")).toStrictEqual([]);
    expect(found("a.ts", "// @generated\n// 全角（a）")).toStrictEqual([]);
    expect(found("a.ts", "// DO NOT EDIT\n// 全角（a）")).toStrictEqual([]);
  });
});

test("先頭の 10 行より後ろにある生成物の印は、判定に使わない", () => {
  expect.hasAssertions();
  withRepo(() => {
    const source = [...Array.from({ length: 10 }, () => "const a = 1;"), "// DO NOT EDIT", "// 全角（a）"].join("\n");
    expect(found("a.ts", source)).toStrictEqual([pair(12, "fullwidth-paren"), pair(12, "fullwidth-paren")]);
  });
});

test("既定では HEAD から変更した行だけを検査し、修正する", () => {
  expect.hasAssertions();
  withRepo(() => {
    commit("a.md", "古い行（a）\n");
    put("a.md", "古い行（a）\n新しい行（b）\n");
    expect(cli("check", "a.md").stderr).not.toContain("a.md:1:");
    expect(cli("fix", "a.md").status).toBe(0);
    expect(read("a.md")).toBe("古い行（a）\n新しい行 (b)\n");
  });
});

test("追加、変更、削除を含む差分から、変更後の行番号だけを検査する", () => {
  expect.hasAssertions();
  withRepo(() => {
    commit("a.md", "一（a）\n二（b）\n三（c）\n四（d）\n");
    put("a.md", "二（b）\n三（c）改\n四（d）\n五（e）\n");
    expect(reportsOf(cli("check", "a.md").stderr).map(([line]) => line)).toStrictEqual([2, 2, 4, 4]);
  });
});

test("変更していない項目は、グループの「。」がそろっていなくても指摘しない", () => {
  expect.hasAssertions();
  withRepo(() => {
    commit("a.md", "- 項目である\n- 別の項目である\n");
    put("a.md", "- 項目である\n- 別の項目である\n- 追加の 1 文目である。2 文目である。\n");
    expect(cli("check", "a.md").status).toBe(0);
    expect(cli("fix", "a.md").status).toBe(0);
    expect(read("a.md")).toBe("- 項目である\n- 別の項目である\n- 追加の 1 文目である。2 文目である。\n");
  });
});

test("--all は変更の有無にかかわらず全行を検査する", () => {
  expect.hasAssertions();
  withRepo(() => {
    commit("a.md", "既存（a）\n");
    put("a.md", "既存（a）\n追加した行\n");
    expect(cli("check", "a.md").status).toBe(0);
    expect(cli("check", "--all", "a.md").status).toBe(1);
  });
});

test("--base で比較先を変える", () => {
  expect.hasAssertions();
  withRepo(() => {
    commit("a.md", "既存（a）\n");
    commit("a.md", "既存（a）\n追加（b）\n");
    expect(cli("check", "a.md").status).toBe(0);
    expect(cli("check", "--base", "HEAD~1", "a.md").status).toBe(1);
  });
});

test("--base に存在しない参照を渡すと、全行を検査する", () => {
  expect.hasAssertions();
  withRepo(() => {
    commit("a.md", "既存（a）\n");
    expect(cli("check", "a.md").status).toBe(0);
    expect(cli("check", "--base", "no-such-ref", "a.md").status).toBe(1);
  });
});

test("空白を含むパスでもステージ済みの内容だけを検査する", () => {
  expect.hasAssertions();
  withRepo(() => {
    const file = "two words.md";
    put(file, "全角（a）。\n");
    git("add", file);
    put(file, "確認する。\n");
    expect(cli("check", "--staged").status).toBe(1);
    git("add", file);
    put(file, "全角（a）。\n");
    expect(cli("check", "--staged").status).toBe(0);
    expect(cli("fix", "--staged").status).toBe(2);
    expect(read(file)).toBe("全角（a）。\n");
  });
});
