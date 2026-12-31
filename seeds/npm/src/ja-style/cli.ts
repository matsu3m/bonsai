import { analyze, isSupported } from "./analyze.ts";
import { changedLines, stagedFiles, stagedLines, stagedSource } from "./diff.ts";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";

const usage = [
  "使い方:",
  "  bonsai ja-style check --staged  ステージ済みの変更を検査する。",
  "  bonsai ja-style fix README.md  README.md の変更箇所を修正する。",
  "  bonsai ja-style <check|fix> [--all | --base REF] [--] FILE...",
].join("\n");

const processFile = (command: "check" | "fix", file: string, all: boolean, base: string, staged: boolean): boolean => {
  const source = staged ? stagedSource(file) : readFileSync(file, "utf8");
  const changed = staged ? stagedLines(file) : (all ? null : changedLines(file, base));
  let result = analyze(file, source, changed);
  if (command === "fix" && result.fixed !== source) {
    writeFileSync(file, result.fixed);
    result = analyze(file, result.fixed, changed);
  }
  for (const v of result.violations) {
    console.error(`${v.file}:${v.line}:${v.column}: ${v.message} [${v.rule}]`);
  }
  return result.violations.length > 0;
};

const main = (args: string[]): number => {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    args,
    options: {
      all: { type: "boolean" },
      base: { type: "string" },
      help: { short: "h", type: "boolean" },
      staged: { type: "boolean" },
    },
  });
  if (values.help === true) {
    process.stdout.write(`${usage}\n`);
    return 0;
  }
  const [command, ...files] = positionals;
  const { all = false, base, staged = false } = values;
  if (command !== "check" && command !== "fix") {
    throw new Error(usage);
  }
  if (staged) {
    if (command !== "check" || all || base !== undefined || files.length > 0) {
      throw new Error(usage);
    }
  } else if (files.length === 0 || (all && base !== undefined) || base === "") {
    throw new Error(usage);
  }
  for (const file of files) {
    if (!existsSync(file)) {
      throw new Error(`ファイルが見つからない: ${file}`);
    }
  }
  const targets = staged ? stagedFiles() : files;
  let failed = false;
  for (const file of targets.filter((candidate) => isSupported(candidate))) {
    if (processFile(command, file, all, base ?? "HEAD", staged)) {
      failed = true;
    }
  }
  return failed ? 1 : 0;
};

export const jaStyle = (args: string[]): number => {
  try {
    return main(args);
  } catch (error) {
    if (error instanceof TypeError && "code" in error && String(error.code).startsWith("ERR_PARSE_ARGS_")) {
      throw new Error(usage, { cause: error });
    }
    throw error;
  }
};
