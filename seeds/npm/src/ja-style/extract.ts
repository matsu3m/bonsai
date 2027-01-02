import type { CommentLine, CommentSyntax } from "./comments.ts";
import { scanComments } from "./comments.ts";
import { tokenize } from "./rules.ts";

// 句点の規則は、行をまたぐ 1 つの文章 (段落、リスト項目、表のセル、コメント) を単位に判定する。
// 同じ group を持つ文章 (同じリストの項目、同じ表の列のセル) は、「。」の有無をそろえる。
export type PeriodTarget = {
  lines: number[];
  text: string;
  insert: { line: number; column: number };
  group?: string;
};

export type LineKind = "comment" | "prose" | "string";
export type ExtractedLine = CommentLine & { block: number; kind: LineKind };
export type Extraction = { lines: ExtractedLine[]; periods: PeriodTarget[] };

const FENCE = /^\s*(?<marker>`{3,}|~{3,})/u;
const FENCE_CLOSE_REST = /^[`~]+\s*$/u;
const LIST_ITEM = /^\s*(?:[-*+]|\d+[.)])\s+/u;
const HEADING = /^\s{0,3}#{1,6}(?:\s|$)/u;
const TABLE_ROW = /^\s*\|/u;
const TABLE_SEPARATOR = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/u;
const QUOTE = /^\s*>/u;
const WHITESPACE = /\s/u;

const fenceMarker = (text: string): string | undefined => FENCE.exec(text)?.groups?.marker;

const tableCells = (text: string): { start: number; end: number }[] => {
  const bars = tokenize(text)
    .filter((token) => token.type === "neutral" && token.text === "|")
    .map((token) => token.start);
  const cells: { start: number; end: number }[] = [];
  const bounds = [-1, ...bars, text.length];
  for (const [k, bound] of bounds.entries()) {
    const following = bounds[k + 1];
    if (following !== undefined) {
      let start = bound + 1;
      let end = following;
      while (start < end && WHITESPACE.test(text.charAt(start))) {
        start += 1;
      }
      while (end > start && WHITESPACE.test(text.charAt(end - 1))) {
        end -= 1;
      }
      if (end > start) {
        cells.push({ end, start });
      }
    }
  }
  return cells;
};

export const extractMarkdown = (source: string): Extraction => {
  const raw = source.split("\n");
  const lines: ExtractedLine[] = [];
  const periods: PeriodTarget[] = [];
  let fence: string | undefined;
  let block: { kind: "list" | "quote" | "paragraph"; numbers: number[]; group?: string } | undefined;
  let listGroups = new Map<number, string>();
  let listCount = 0;
  // 表の先頭行 (見出し) は文章ではないため、そろえる対象にしない。
  let table: { id: number; rows: number } | undefined;
  let tableCount = 0;

  const flush = () => {
    if (!block) {
      return;
    }
    const last = block.numbers.at(-1) ?? 0;
    periods.push({
      group: block.group,
      insert: { column: (raw[last - 1] ?? "").trimEnd().length, line: last },
      lines: block.numbers,
      text: block.numbers.map((number) => (raw[number - 1] ?? "").trim()).join(""),
    });
    block = undefined;
  };
  const endList = () => {
    listGroups = new Map();
  };
  const listGroupOf = (indent: number): string => {
    for (const depth of listGroups.keys()) {
      if (depth > indent) {
        listGroups.delete(depth);
      }
    }
    const existing = listGroups.get(indent);
    if (existing !== undefined) {
      return existing;
    }
    listCount += 1;
    const created = `list:${listCount}`;
    listGroups.set(indent, created);
    return created;
  };

  // 閉じる行がなければ、front matter とみなさず、先頭の行も本文として扱う。
  const frontMatterEnd = raw[0]?.trim() === "---" ? raw.findIndex((line, k) => k > 0 && line.trim() === "---") : -1;

  for (let index = frontMatterEnd === -1 ? 0 : frontMatterEnd + 1; index < raw.length; index += 1) {
    const number = index + 1;
    const text = raw[index] ?? "";
    const trimmed = text.trim();
    const marker = fenceMarker(text);

    if (fence !== undefined) {
      if (
        marker !== undefined &&
        marker.startsWith(fence.charAt(0)) &&
        marker.length >= fence.length &&
        FENCE_CLOSE_REST.test(trimmed)
      ) {
        fence = undefined;
      }
    } else if (marker !== undefined) {
      flush();
      endList();
      table = undefined;
      fence = marker;
    } else if (trimmed === "" || trimmed.startsWith("<")) {
      flush();
      table = undefined;
    } else {
      lines.push({ block: number, kind: "prose", number, offset: 0, text });

      if (!TABLE_ROW.test(text)) {
        table = undefined;
      }
      if (HEADING.test(text)) {
        flush();
        endList();
      } else if (TABLE_ROW.test(text)) {
        flush();
        endList();
        if (table === undefined) {
          tableCount += 1;
          table = { id: tableCount, rows: 0 };
        }
        if (!TABLE_SEPARATOR.test(text)) {
          const row = table.rows;
          table.rows += 1;
          for (const [column, cell] of tableCells(text).entries()) {
            periods.push({
              group: row === 0 ? undefined : `table:${table.id}:${column}`,
              insert: { column: cell.end, line: number },
              lines: [number],
              text: text.slice(cell.start, cell.end),
            });
          }
        }
      } else if (LIST_ITEM.test(text)) {
        flush();
        block = { group: listGroupOf(/^\s*/u.exec(text)?.[0].length ?? 0), kind: "list", numbers: [number] };
      } else if (QUOTE.test(text)) {
        if (block?.kind === "quote") {
          block.numbers.push(number);
        } else {
          flush();
          endList();
          block = { kind: "quote", numbers: [number] };
        }
      } else if (block) {
        block.numbers.push(number);
      } else {
        endList();
        block = { kind: "paragraph", numbers: [number] };
      }
    }
  }
  flush();
  return { lines, periods };
};

const JS_TITLE =
  /\b(?:describe|it|(?<!\.\s*)test|suite|context)(?:\.(?:only|skip|todo|concurrent|sequential|fails|step|each(?:\([^()\n]*\))?))*\s*\(\s*(?<quote>["'`])(?<title>(?:\\.|(?!\k<quote>)[^\\\n])*)\k<quote>/dgu;
const JS_ERROR =
  /\b(?:new\s+)?(?:[A-Z]\w*)?Error\s*\(\s*(?<quote>["'`])(?<title>(?:\\.|(?!\k<quote>)[^\\\n])*)\k<quote>/dgu;
const GO_RUN = /\bt\.Run\(\s*"(?<title>(?:\\.|[^"\\\n])*)"/dgu;
const GO_CASE = /^[ \t]*(?:name|desc|description|title)\s*:\s*"(?<title>(?:\\.|[^"\\\n])*)"/dgmu;

export type TitleSyntax = "js" | "go" | "go-test";

const extractStrings = (
  source: string,
  syntax: TitleSyntax,
  stringStarts: ReadonlySet<number>,
  mode: "style" | "proofread",
): ExtractedLine[] => {
  const lineStarts = [0];
  for (let k = 0; k < source.length; k += 1) {
    if (source[k] === "\n") {
      lineStarts.push(k + 1);
    }
  }
  const lines: ExtractedLine[] = [];
  const collect = (pattern: RegExp) => {
    for (const match of source.matchAll(pattern)) {
      const start = match.indices?.groups?.title?.[0];
      if (start !== undefined && stringStarts.has(start)) {
        const number = lineStarts.findLastIndex((lineStart) => lineStart <= start) + 1;
        lines.push({ block: number, kind: "string", number, offset: start - (lineStarts[number - 1] ?? 0), text: match.groups?.title ?? "" });
      }
    }
  };
  if (syntax === "js") {
    collect(JS_TITLE);
    if (mode === "proofread") {
      collect(JS_ERROR);
    }
  } else {
    collect(GO_RUN);
    if (syntax === "go-test") {
      collect(GO_CASE);
    }
  }
  return lines;
};

export const extractComments = (
  source: string,
  syntax: CommentSyntax,
  titles?: TitleSyntax,
  mode: "style" | "proofread" = "style",
): Extraction => {
  const lines: ExtractedLine[] = [];
  const periods: PeriodTarget[] = [];
  // 文字列に含まれるコード例を除外するため、コメントの走査時に記録した文字列の開始位置と照合する。
  const stringStarts = titles === undefined ? undefined : new Set<number>();
  for (const block of scanComments(source, syntax, stringStarts)) {
    lines.push(...block.map((line) => ({ ...line, block: block[0]?.number ?? line.number, kind: "comment" as const })));
    const last = block.at(-1);
    if (last !== undefined) {
      periods.push({
        insert: { column: last.offset + last.text.trimEnd().length, line: last.number },
        lines: block.map((entry) => entry.number),
        text: block.map((entry) => entry.text.trim()).join(""),
      });
    }
  }
  if (titles !== undefined && stringStarts !== undefined) {
    lines.push(...extractStrings(source, titles, stringStarts, mode));
  }
  return { lines, periods };
};
