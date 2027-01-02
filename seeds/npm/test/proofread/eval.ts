import { checkResults, collectTargets, excerpt, field, prompt } from "../../src/proofread/review.ts";
import { cases } from "./cases.ts";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { runReviewer } from "../../src/proofread/runner.ts";

const ROUNDS = 3;
const MARKER = /(?<label>KEEP|STOP)\|/u;

const expected: string[] = [];
const files = Object.entries(cases).map(([file, marked]) => {
  const labels = new Map(marked.split("\n").flatMap((line, index) => {
    const label = MARKER.exec(line)?.groups?.label;
    return label === undefined ? [] : [[index + 1, label] as const];
  }));
  const source = marked.replaceAll(new RegExp(MARKER, "gu"), "");
  const targets = collectTargets(file, source, () => true);
  if (targets.length !== labels.size) {
    throw new Error(`Unlabeled target in ${file}`);
  }
  for (const { line } of targets) {
    const label = labels.get(line);
    if (label === undefined) {
      throw new Error(`Unlabeled target at ${file}:${line}`);
    }
    expected.push(label);
  }
  return { excerpt: { file, text: excerpt(source, targets.map(({ line }) => line)) }, targets };
});
const targets = files.flatMap((file) => file.targets);

const judge = (reviewer: "claude" | "codex") => {
  const response = runReviewer(reviewer, prompt(targets, files.map((file) => file.excerpt)));
  checkResults(response, targets);
  const results: unknown = field(response, "results");
  return Array.isArray(results) ? results.map((result: unknown) => field(result, "verdict")) : [];
};

const main = async () => {
  const [reviewer = "claude", once] = process.argv.slice(2);
  if (reviewer !== "claude" && reviewer !== "codex") {
    throw new Error("Usage: eval.ts [claude|codex]");
  }
  if (once === "once") {
    process.stdout.write(JSON.stringify(judge(reviewer)));
    return 0;
  }
  const rounds = await Promise.all(
    Array.from({ length: ROUNDS }, async () => {
      const { stdout } = await promisify(execFile)(process.execPath, [import.meta.filename, reviewer, "once"]);
      const verdicts: unknown = JSON.parse(stdout);
      return Array.isArray(verdicts) ? verdicts.map(String) : [];
    }),
  );
  let missed = 0;
  let blocked = 0;
  for (const [id, { file, line, text }] of targets.entries()) {
    const kept = rounds.filter((verdicts) => verdicts[id] === "keep").length;
    const wrong = expected[id] === "STOP" ? kept : ROUNDS - kept;
    if (expected[id] === "STOP") {
      missed += wrong;
    } else {
      blocked += wrong;
    }
    if (wrong > 0) {
      process.stdout.write(`${wrong}/${ROUNDS} ${expected[id]} ${file}:${line} ${text}\n`);
    }
  }
  const stops = expected.filter((label) => label === "STOP").length * ROUNDS;
  process.stdout.write(`見逃し ${missed}/${stops}、誤った指摘 ${blocked}/${expected.length * ROUNDS - stops}\n`);
  return missed > 0 ? 1 : 0;
};

process.exitCode = await main();
