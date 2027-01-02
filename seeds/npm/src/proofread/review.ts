import type { LineKind } from "../ja-style/extract.ts";
import { readFileSync } from "node:fs";

export type Target = { file: string; kind: LineKind; line: number; text: string };
export type Excerpt = { file: string; text: string };

const rules = ["pass", "typo", "grammar", "clarity", "wording", "delete", "rewrite", "advice"];
const properties = {
  id: { type: "integer" },
  quote: { type: "string" },
  reason: { type: "string" },
  rule: { enum: rules, type: "string" },
  suggestion: { type: "string" },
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

const instructions = new URL("../../configs/proofread/prompt.md", import.meta.url);

export const prompt = (targets: Target[], excerpts: Excerpt[]) =>
  [
    readFileSync(instructions, "utf8"),
    JSON.stringify({ excerpts, targets: targets.map((target, id) => ({ id, ...target })) }),
  ].join("\n");

export const field = (value: unknown, key: string): unknown =>
  typeof value === "object" && value !== null ? Reflect.get(value, key) : undefined;

const message = (value: unknown): value is string =>
  typeof value === "string" && value.trim() !== "";

export const checkResults = (response: unknown, targets: Target[]) => {
  const results: unknown = field(response, "results");
  if (!Array.isArray(results) || results.length !== targets.length) {
    throw new Error("Incomplete proofreading results");
  }
  const findings: string[] = [];
  let failed = false;
  for (const [id, target] of targets.entries()) {
    const entry: unknown = results[id];
    const rule = field(entry, "rule");
    const quote = field(entry, "quote");
    const reason = field(entry, "reason");
    const suggestion = field(entry, "suggestion");
    if (field(entry, "id") !== id || typeof rule !== "string" || !rules.includes(rule)) {
      throw new Error(`Invalid proofreading result for id ${id}`);
    }
    if (rule === "pass") {
      if (quote !== "" || reason !== "" || suggestion !== "") {
        throw new Error(`Contradictory proofreading result for id ${id}`);
      }
    } else {
      if (
        !message(quote) ||
        !target.text.includes(quote) ||
        !message(reason) ||
        (rule === "delete" ? suggestion !== "" : !message(suggestion))
      ) {
        throw new Error(`Invalid proofreading finding for id ${id}`);
      }
      const change = message(suggestion) ? `${quote} → ${suggestion}` : quote;
      findings.push(`${target.file}:${target.line} [${rule}] ${reason} (${change})`);
      if (rule !== "advice") {
        failed = true;
      }
    }
  }
  return { failed, findings };
};
