import type { Kind } from "./profiles.ts";
import { PROFILES } from "./profiles.ts";
import type { Part } from "./chunks.ts";

export type Verdict = "keep" | "delete" | "rewrite";
export type AnswerEntry = { path: string; start: number; end: number; kind: string; verdict?: Verdict; reason?: string };

const ANSWER_LINE =
  /^(?<path>.+):(?<start>\d+)(?:-(?<end>\d+))? \| (?<kind>[a-z]+)(?: \| (?<verdict>keep|delete|rewrite)(?: \| (?<reason>.+))?)?$/u;

// 判定の答えの書式に合う行かどうかを返す。CLI の出力から、前置きや囲みを除くために使う。
export const isAnswerLine = (line: string): boolean => ANSWER_LINE.test(line.trim());

export const parseAnswer = (text: string, kind: Kind): { entries: AnswerEntry[]; errors: string[] } => {
  const { judged, skipped } = PROFILES[kind].classes;
  const entries: AnswerEntry[] = [];
  const errors: string[] = [];
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (trimmed !== "" && !trimmed.startsWith("#")) {
      const groups = ANSWER_LINE.exec(trimmed)?.groups;
      if (groups?.path === undefined || groups.start === undefined || groups.kind === undefined) {
        errors.push(`書式が不正: ${trimmed}`);
      } else {
        const start = Number(groups.start);
        const end = groups.end === undefined ? start : Number(groups.end);
        const verdict = groups.verdict === "keep" || groups.verdict === "delete" || groups.verdict === "rewrite" ? groups.verdict : undefined;
        if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 1 || end < 1) {
          errors.push(`行番号が不正: ${trimmed}`);
        } else if (end < start) {
          errors.push(`範囲が逆: ${trimmed}`);
        } else if (groups.kind !== judged && groups.kind !== skipped) {
          errors.push(`この種類では使えない分類: ${trimmed}`);
        } else if (groups.kind === judged && verdict === undefined) {
          errors.push(`判定がない: ${trimmed}`);
        } else if (groups.kind !== judged && verdict !== undefined) {
          errors.push(`判定を付けられるのは ${judged} だけ: ${trimmed}`);
        } else if (verdict !== undefined && verdict !== "keep" && groups.reason === undefined) {
          errors.push(`${verdict} に理由がない: ${trimmed}`);
        } else {
          entries.push({ end, kind: groups.kind, path: groups.path, reason: groups.reason, start, verdict });
        }
      }
    }
  }
  return { entries, errors };
};

const summarize = (numbers: number[]): string => {
  const ranges: string[] = [];
  const sorted = numbers.toSorted((a, b) => a - b);
  for (let index = 0; index < sorted.length; index += 1) {
    const first = sorted[index] ?? 0;
    let last = first;
    while (sorted[index + 1] === last + 1) {
      last += 1;
      index += 1;
    }
    ranges.push(first === last ? String(first) : `${first}-${last}`);
  }
  return ranges.slice(0, 10).join(", ") + (ranges.length > 10 ? ", ..." : "");
};

// 担当行のすべてが、ちょうど 1 回ずつ答えに現れているかを検査する。
// 連続する行を 1 つの範囲にまとめると、間の文脈行を含みやすいため、担当行でない行の答えは無視する。
export const checkCoverage = (parts: Part[], entries: AnswerEntry[]): string[] => {
  const errors: string[] = [];
  for (const part of parts) {
    const assigned = new Set(part.assigned);
    const covered = new Set<number>();
    const duplicated: number[] = [];
    for (const entry of entries.filter((candidate) => candidate.path === part.path)) {
      for (const number of assigned) {
        if (number < entry.start || number > entry.end) {
          continue;
        }
        if (covered.has(number)) {
          duplicated.push(number);
        } else {
          covered.add(number);
        }
      }
    }
    const missing = part.assigned.filter((number) => !covered.has(number));
    if (missing.length > 0) {
      errors.push(`${part.path}: 答えにない担当行 ${summarize(missing)}`);
    }
    if (duplicated.length > 0) {
      errors.push(`${part.path}: 答えが重複した行 ${summarize(duplicated)}`);
    }
  }
  const known = new Set(parts.map((part) => part.path));
  for (const path of new Set(entries.map((entry) => entry.path))) {
    if (!known.has(path)) {
      errors.push(`${path}: このまとまりにないファイル`);
    }
  }
  return errors;
};
