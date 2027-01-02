import type { Extraction, PeriodTarget, TitleSyntax } from "./extract.ts";
import type { PeriodInfo, RuleId } from "./rules.ts";
import { basename, extname } from "node:path";
import { checkText, missingFinalPeriod, normalizeText, periodInfo } from "./rules.ts";
import { extractComments, extractMarkdown } from "./extract.ts";
import type { CommentSyntax } from "./comments.ts";

export type Violation = { file: string; line: number; column: number; rule: RuleId; message: string };

const IGNORE = "ja-style-ignore";
const IGNORE_NEXT = "ja-style-ignore-next-line";

type FileSyntax = { kind: "markdown" } | { kind: "comments"; syntax: CommentSyntax };

const MARKDOWN: FileSyntax = { kind: "markdown" };
const commentsOf = (syntax: CommentSyntax): FileSyntax => ({ kind: "comments", syntax });

const EXTENSION_SYNTAX = new Map<string, FileSyntax>([
  [".bash", commentsOf("hash")],
  [".c", commentsOf("c")],
  [".cc", commentsOf("c")],
  [".cjs", commentsOf("js")],
  [".cpp", commentsOf("c")],
  [".css", commentsOf("css")],
  [".cts", commentsOf("js")],
  [".go", commentsOf("go")],
  [".h", commentsOf("c")],
  [".hpp", commentsOf("c")],
  [".htm", commentsOf("html")],
  [".html", commentsOf("html")],
  [".java", commentsOf("c")],
  [".js", commentsOf("js")],
  [".json5", commentsOf("c")],
  [".jsx", commentsOf("js")],
  [".kt", commentsOf("c")],
  [".markdown", MARKDOWN],
  [".md", MARKDOWN],
  [".mdx", MARKDOWN],
  [".mjs", commentsOf("js")],
  [".mts", commentsOf("js")],
  [".pkl", commentsOf("c")],
  [".proto", commentsOf("c")],
  [".py", commentsOf("python")],
  [".rs", commentsOf("rust")],
  [".scss", commentsOf("c")],
  [".sh", commentsOf("hash")],
  [".sql", commentsOf("sql")],
  [".swift", commentsOf("c")],
  [".toml", commentsOf("hash")],
  [".ts", commentsOf("js")],
  [".tsx", commentsOf("js")],
  [".txt", MARKDOWN],
  [".yaml", commentsOf("hash")],
  [".yml", commentsOf("hash")],
  [".zsh", commentsOf("hash")],
]);

const FILENAME_SYNTAX = new Map<string, FileSyntax>([
  [".dockerignore", commentsOf("hash")],
  [".gitattributes", commentsOf("hash")],
  [".gitignore", commentsOf("hash")],
  ["Dockerfile", commentsOf("hash")],
  ["Makefile", commentsOf("hash")],
]);

const syntaxOf = (file: string): FileSyntax | undefined => {
  const name = basename(file);
  const byName = FILENAME_SYNTAX.get(name);
  if (byName !== undefined) {
    return byName;
  }
  if (name.startsWith("Dockerfile.")) {
    return commentsOf("hash");
  }
  return EXTENSION_SYNTAX.get(extname(name).toLowerCase());
};

const titleSyntax = (file: string, syntax: CommentSyntax): TitleSyntax | undefined => {
  if (syntax === "js") {
    return "js";
  }
  if (syntax === "go") {
    return basename(file).endsWith("_test.go") ? "go-test" : "go";
  }
  return undefined;
};

export const isMarkdown = (file: string): boolean => syntaxOf(file)?.kind === "markdown";

export const isSupported = (file: string): boolean => syntaxOf(file) !== undefined;

// 生成物は人が書いた文章ではなく、直しても再生成で戻るため、検査しない。
const GENERATED_NAME = /(?:^|[.-])(?:gen|generated)\.[A-Za-z0-9]+$/u;
const GENERATED_MARK = /@generated|do not edit|auto-?generated|code generated/iu;

const isGenerated = (file: string, source: string): boolean =>
  GENERATED_NAME.test(basename(file)) || GENERATED_MARK.test(source.split("\n", 10).join("\n"));

export const extract = (file: string, source: string, mode: "style" | "proofread"): Extraction => {
  const syntax = syntaxOf(file);
  if (syntax === undefined || isGenerated(file, source)) {
    return { lines: [], periods: [] };
  }
  if (syntax.kind === "markdown") {
    return extractMarkdown(source);
  }
  return extractComments(source, syntax.syntax, titleSyntax(file, syntax.syntax), mode);
};

// 混在のときも付ける側にそろえるのは、2 文以上の文章がある場合の修正方向と同じにするため。
const groupsNeedingPeriod = (targets: { info: PeriodInfo; target: PeriodTarget }[]): Set<string> => {
  const members = new Map<string, PeriodInfo[]>();
  for (const { info, target } of targets) {
    if (target.group !== undefined && info.takesPeriod) {
      members.set(target.group, [...(members.get(target.group) ?? []), info]);
    }
  }
  const needing = new Set<string>();
  for (const [group, infos] of members) {
    const hasMultipleSentences = infos.some((info) => info.sentences >= 2);
    const isMixed = infos.some((info) => info.endsWithPeriod) && infos.some((info) => !info.endsWithPeriod);
    if (hasMultipleSentences || isMixed) {
      needing.add(group);
    }
  }
  return needing;
};

export const analyze = (
  file: string,
  source: string,
  changed: ReadonlySet<number> | null,
): { violations: Violation[]; fixed: string } => {
  const extraction = extract(file, source, "style");
  if (extraction.lines.length === 0 && extraction.periods.length === 0) {
    return { fixed: source, violations: [] };
  }
  const original = source.split("\n");
  const ignored = (number: number) =>
    original[number - 1]?.includes(IGNORE) === true || original[number - 2]?.includes(IGNORE_NEXT) === true;
  const touched = (number: number) => changed === null || changed.has(number);
  const inScope = (number: number) => touched(number) && !ignored(number);

  const violations: Violation[] = [];
  for (const line of extraction.lines) {
    if (inScope(line.number)) {
      for (const issue of checkText(line.text)) {
        violations.push({
          column: line.offset + issue.column + 1,
          file,
          line: line.number,
          message: issue.message,
          rule: issue.rule,
        });
      }
    }
  }

  const periodInfos = extraction.periods.map((target) => ({ info: periodInfo(target.text), target }));
  const unifiedGroups = groupsNeedingPeriod(periodInfos);

  const insertions = new Map<number, number[]>();
  for (const { info, target } of periodInfos) {
    const grouped = target.group !== undefined && unifiedGroups.has(target.group);
    const missing = grouped ? info.takesPeriod && !info.endsWithPeriod : missingFinalPeriod(target.text);
    if (!target.lines.some(ignored) && target.lines.some(touched) && missing) {
      violations.push({
        column: target.insert.column + 1,
        file,
        line: target.insert.line,
        message: grouped
          ? "同じリストまたは表の列の中で、「。」の有無をそろえる。"
          : "2 文以上の文章は末尾の文にも「。」を付ける。",
        rule: "final-period",
      });
      insertions.set(target.insert.line, [...(insertions.get(target.insert.line) ?? []), target.insert.column]);
    }
  }

  // 正規化は文字数を変えて桁位置がずれるため、先に句点を挿入する。
  const fixed = [...original];
  for (const [number, columns] of insertions) {
    let text = fixed[number - 1] ?? "";
    for (const column of columns.toSorted((a, b) => b - a)) {
      text = `${text.slice(0, column)}。${text.slice(column)}`;
    }
    fixed[number - 1] = text;
  }
  const byLine = new Map<number, typeof extraction.lines>();
  for (const line of extraction.lines) {
    byLine.set(line.number, [...(byLine.get(line.number) ?? []), line]);
  }
  for (const [number, entries] of byLine) {
    if (inScope(number)) {
      let text = fixed[number - 1] ?? "";
      for (const entry of entries.toSorted((a, b) => b.offset - a.offset)) {
        const inserted = (insertions.get(number) ?? []).filter(
          (column) => column >= entry.offset && column <= entry.offset + entry.text.length,
        ).length;
        const end = entry.offset + entry.text.length + inserted;
        text = `${text.slice(0, entry.offset)}${normalizeText(text.slice(entry.offset, end))}${text.slice(end)}`;
      }
      fixed[number - 1] = text;
    }
  }
  return { fixed: fixed.join("\n"), violations };
};
