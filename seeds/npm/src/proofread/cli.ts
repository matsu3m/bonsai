import type { Excerpt, Target } from "./review.ts";
import { checkResults, collectTargets, excerpt, prompt, truncatedComment } from "./review.ts";
import { stagedFiles, stagedLines, stagedSnapshot, stagedSource } from "../ja-style/diff.ts";
import { isSupported } from "../ja-style/analyze.ts";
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
  const excerpts: Excerpt[] = [];
  const targets: Target[] = [];
  for (const file of stagedFiles().filter((path) => isSupported(path))) {
    const source = stagedSource(file);
    const changed = stagedLines(file, truncatedComment(file));
    const found = collectTargets(file, source, (line) => changed.has(line));
    if (found.length > 0) {
      excerpts.push({ file, text: excerpt(source, found.map(({ line }) => line)) });
      targets.push(...found);
    }
  }
  const findings = targets.length > 0 ? checkResults(runReviewer(reviewer, prompt(targets, excerpts)), targets) : [];
  for (const finding of findings) {
    console.error(finding);
  }
  if (snapshot !== stagedSnapshot()) {
    throw new Error("The Git index changed during proofreading. Run again.");
  }
  return findings.length > 0 ? 1 : 0;
};
