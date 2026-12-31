import { analyze, isSupported } from "../ja-style/analyze.ts";
import { checkResults, prompt } from "./review.ts";
import { stagedFiles, stagedLines, stagedSnapshot, stagedSource } from "../ja-style/diff.ts";
import { JAPANESE } from "../ja-style/rules.ts";
import type { Target } from "./review.ts";
import { parseArgs } from "node:util";
import { readFileSync } from "node:fs";
import { runReviewer } from "./runner.ts";

const usage = "Usage: bonsai proofread (--staged | --stdin) [--reviewer claude|codex]";

export const proofread = (args: string[]) => {
  const { values } = parseArgs({
    args,
    options: {
      reviewer: { default: "claude", type: "string" },
      staged: { default: false, type: "boolean" },
      stdin: { default: false, type: "boolean" },
    },
  });
  const { reviewer, staged, stdin } = values;
  if (staged === stdin || (reviewer !== "claude" && reviewer !== "codex")) {
    throw new Error(usage);
  }
  const snapshot = staged ? stagedSnapshot() : undefined;
  const targets: Target[] = [];
  let failed = false;
  for (const file of staged ? stagedFiles().filter((path) => isSupported(path)) : ["stdin.md"]) {
    const source = staged ? stagedSource(file) : readFileSync(0, "utf8");
    const changed = staged ? stagedLines(file) : null;
    const { lines, violations } = analyze(file, source, changed, "proofread");
    for (const issue of violations) {
      console.error(`${file}:${issue.line}:${issue.column}: ${issue.message} [${issue.rule}]`);
      failed = true;
    }
    for (const { number, text } of lines) {
      if (JAPANESE.test(text)) {
        targets.push({ file, line: number, text: text.trim() });
      }
    }
  }
  if (!failed && targets.length > 0) {
    const result = checkResults(runReviewer(reviewer, prompt(targets)), targets);
    for (const finding of result.findings) {
      console.error(finding);
    }
    ({ failed } = result);
  }
  if (staged && snapshot !== stagedSnapshot()) {
    throw new Error("The Git index changed during proofreading. Run again.");
  }
  return failed ? 1 : 0;
};
