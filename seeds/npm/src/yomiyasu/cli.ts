import { stagedFiles, stagedLines, stagedSource } from "../ja-style/diff.ts";
import { collectTargets } from "../proofread/review.ts";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { isMarkdown } from "../ja-style/analyze.ts";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { spawnSync } from "node:child_process";

const usage = "使い方: bonsai yomiyasu --staged";

const script = (): string => {
  const found = [process.cwd(), homedir()]
    .flatMap((root) => [".claude", ".agents", ".codex"].map((agent) => join(root, agent, "skills/yomiyasu/scripts/yomiyasu_check.py")))
    .find((path) => existsSync(path));
  if (found === undefined) {
    throw new Error("yomiyasu の skill が見つからない。インストールした後に再度実行する。");
  }
  return found;
};

const changesJapanese = (file: string, source: string): boolean => {
  const changed = stagedLines(file);
  return collectTargets(file, source, (line) => changed.has(line)).length > 0;
};

const isProofread = (path: string, source: string): boolean => {
  const result = spawnSync("python3", [path, "verify", "--final", "-"], { encoding: "utf8", input: source, timeout: 30_000 });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0 && result.status !== 1) {
    throw new Error(`yomiyasu の記録を確認できない。\n${result.stderr}`);
  }
  return result.status === 0;
};

export const yomiyasu = (args: string[]): number => {
  const { values } = parseArgs({ args, options: { staged: { default: false, type: "boolean" } } });
  if (!values.staged) {
    throw new Error(usage);
  }
  const documents = stagedFiles()
    .filter((file) => isMarkdown(file))
    .map((file) => ({ file, source: stagedSource(file) }))
    .filter(({ file, source }) => changesJapanese(file, source));
  if (documents.length === 0) {
    return 0;
  }
  const path = script();
  const missing = documents.filter(({ source }) => !isProofread(path, source));
  for (const { file } of missing) {
    console.error(`${file}: yomiyasu で校正した記録がない。`);
  }
  if (missing.length > 0) {
    console.error("yomiyasu の skill に --doc-type formal を指定して校正し、校正後の内容をそのままステージする。");
  }
  return missing.length > 0 ? 1 : 0;
};
