import { JAPANESE } from "../ja-style/rules.ts";
import type { LineKind } from "../ja-style/extract.ts";
import { extract } from "../ja-style/analyze.ts";
import { readFileSync } from "node:fs";

export type Target = { file: string; kind: LineKind; line: number; text: string };
export type Excerpt = { file: string; text: string };

const verdicts = ["keep", "rewrite", "delete"];
const properties = {
  id: { type: "integer" },
  quote: { type: "string" },
  reason: { type: "string" },
  risk: { type: "string" },
  suggestion: { type: "string" },
  verdict: { enum: verdicts, type: "string" },
};
export const schema = JSON.stringify({
  additionalProperties: false,
  properties: {
    results: {
      items: {
        additionalProperties: false,
        properties,
        required: Object.keys(properties),
        type: "object",
      },
      type: "array",
    },
  },
  required: ["results"],
  type: "object",
});

const CONTEXT = 50;

export const excerpt = (source: string, targets: number[]): string => {
  const lines = source.split("\n");
  const visible = lines.flatMap((text, index) =>
    targets.some((target) => Math.abs(target - index - 1) <= CONTEXT) ? [{ number: index + 1, text }] : [],
  );
  return visible
    .map(({ number, text }, index) => {
      const gap = index > 0 && visible[index - 1]?.number !== number - 1 ? "...\n" : "";
      return `${gap}${number} | ${text}`;
    })
    .join("\n");
};

export const collectTargets = (file: string, source: string, changed: (line: number) => boolean): Target[] => {
  const blocks = new Map<string, { kind: LineKind; lines: { number: number; text: string }[] }>();
  for (const [index, { block, kind, number, text }] of extract(file, source, "proofread").lines.entries()) {
    const key = kind === "comment" ? `${kind}:${block}` : String(index);
    const entry = blocks.get(key) ?? { kind, lines: [] };
    entry.lines.push({ number, text: text.trim() });
    blocks.set(key, entry);
  }
  return [...blocks.values()].flatMap(({ kind, lines }) => {
    const text = lines.map((line) => line.text).join("\n").trim();
    const relevant = kind === "comment" ? text !== "" : JAPANESE.test(text);
    const line = lines.find(({ number }) => changed(number))?.number;
    return relevant && line !== undefined ? [{ file, kind, line, text }] : [];
  });
};

const instructions = ["prompt.md", "../rules/code-comment-style.md", "../rules/japanese-writing.md"].map(
  (file) => new URL(file, import.meta.url),
);

export const prompt = (targets: Target[], excerpts: Excerpt[]) =>
  [
    ...instructions.map((file) => readFileSync(file, "utf8")),
    "# 入力\n",
    JSON.stringify({ excerpts, targets: targets.map((target, id) => ({ id, ...target })) }),
  ].join("\n");

export const field = (value: unknown, key: string): unknown =>
  typeof value === "object" && value !== null ? Reflect.get(value, key) : undefined;

const compact = (text: string) => text.replaceAll(/\s+/gu, "");

const message = (value: unknown): value is string =>
  typeof value === "string" && value.trim() !== "";

export const checkResults = (response: unknown, targets: Target[]) => {
  const results: unknown = field(response, "results");
  if (!Array.isArray(results) || results.length !== targets.length) {
    throw new Error("Incomplete proofreading results");
  }
  const findings: string[] = [];
  for (const [id, target] of targets.entries()) {
    const entry: unknown = results[id];
    const verdict = field(entry, "verdict");
    const quote = field(entry, "quote");
    const reason = field(entry, "reason");
    const risk = field(entry, "risk");
    const suggestion = field(entry, "suggestion");
    if (field(entry, "id") !== id || typeof verdict !== "string" || !verdicts.includes(verdict)) {
      throw new Error(`Invalid proofreading result for id ${id}`);
    }
    if (verdict === "keep") {
      if (quote !== "" || reason !== "" || suggestion !== "" || (target.kind === "comment" && !message(risk))) {
        throw new Error(`Contradictory proofreading result for id ${id}`);
      }
    } else {
      if (
        !message(quote) ||
        !compact(target.text).includes(compact(quote)) ||
        !message(reason) ||
        (verdict === "delete" ? suggestion !== "" : !message(suggestion))
      ) {
        throw new Error(`Invalid proofreading finding for id ${id}`);
      }
      const change = message(suggestion) ? `${quote} → ${suggestion}` : quote;
      findings.push(`${target.file}:${target.line} [${verdict}] ${reason} (${change})`);
    }
  }
  return findings;
};
