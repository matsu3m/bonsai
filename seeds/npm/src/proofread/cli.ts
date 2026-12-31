import { checkResults, prompt } from "./review.ts";
import { extract, isSupported } from "../ja-style/analyze.ts";
import { stagedFiles, stagedLines, stagedSnapshot, stagedSource } from "../ja-style/diff.ts";
import { JAPANESE } from "../ja-style/rules.ts";
import type { Target } from "./review.ts";
import { parseArgs } from "node:util";
import { runReviewer } from "./runner.ts";

const usage = "Usage: bonsai proofread --staged [--reviewer claude|codex]";

export const proofread = (args: string[]) => {
  const { values } = parseArgs({
    args,
    options: {
      reviewer: { default: "claude", type: "string" },
      staged: { default: false, type: "boolean" },
    },
  });
  const { reviewer, staged } = values;
  if (!staged || (reviewer !== "claude" && reviewer !== "codex")) {
    throw new Error(usage);
  }
  const snapshot = stagedSnapshot();
  const targets: Target[] = [];
  for (const file of stagedFiles().filter((path) => isSupported(path))) {
    const source = stagedSource(file);
    const changed = stagedLines(file);
    for (const { number, text } of extract(file, source, "proofread").lines) {
      if (changed.has(number) && JAPANESE.test(text)) {
        targets.push({ file, line: number, text: text.trim() });
      }
    }
  }
  let failed = false;
  if (targets.length > 0) {
    const result = checkResults(runReviewer(reviewer, prompt(targets)), targets);
    for (const finding of result.findings) {
      console.error(finding);
    }
    ({ failed } = result);
  }
  if (snapshot !== stagedSnapshot()) {
    throw new Error("The Git index changed during proofreading. Run again.");
  }
  return failed ? 1 : 0;
};
