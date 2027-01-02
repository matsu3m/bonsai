import { gitText } from "./git.ts";
import { parseArgs } from "node:util";
import { reviewStaged } from "./review.ts";
import { stagedSnapshot } from "../ja-style/diff.ts";

const usage = "Usage: bonsai proofread --staged [--reviewer claude|codex]";

export const proofread = async (args: string[]) => {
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
  const findings = await reviewStaged(gitText(process.cwd(), "rev-parse", "--show-toplevel"), reviewer);
  for (const finding of findings) {
    console.error(finding);
  }
  if (snapshot !== stagedSnapshot()) {
    throw new Error("The Git index changed during proofreading. Run again.");
  }
  return findings.length > 0 ? 1 : 0;
};
