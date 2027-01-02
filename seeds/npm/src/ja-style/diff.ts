import { existsSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const git = (args: string[]): string =>
  execFileSync("git", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] });

const parseChangedLines = (diff: string): Set<number> => {
  const lines = new Set<number>();
  for (const match of diff.matchAll(/^@@ -\d+(?:,\d+)? \+(?<start>\d+)(?:,(?<count>\d+))? @@/gmu)) {
    const { groups } = match;
    const start = Number(groups?.start);
    const count = groups?.count === undefined ? 1 : Number(groups.count);
    for (let k = 0; k < count; k += 1) {
      lines.add(start + k);
    }
  }
  return lines;
};

// 差分を取れないファイル (未追跡など) は、全行を対象にするため null を返す。
export const changedLines = (file: string, base: string): Set<number> | null => {
  try {
    const diff = git(["diff", "--no-color", "-U0", base, "--", file]);
    if (diff !== "") {
      return parseChangedLines(diff);
    }
    git(["ls-files", "--error-unmatch", "--", file]);
    return new Set();
  } catch {
    return null;
  }
};

export const stagedFiles = () =>
  git(["diff", "--cached", "--ignore-submodules=all", "--name-only", "--diff-filter=ACMRT", "-z"]).split("\0").filter(Boolean);

export const stagedSource = (file: string) => git(["show", `:${file}`]);

export const stagedSnapshot = () =>
  git(["diff", "--cached", "--raw", "--no-abbrev", "--no-ext-diff", "--no-textconv", "-z"]);

const mergeHeads = (): string[] => {
  const path = git(["rev-parse", "--git-path", "MERGE_HEAD"]).trim();
  return existsSync(path) ? readFileSync(path, "utf8").split("\n").filter(Boolean) : [];
};

// merge で取り込むブランチ側の変更を検査しないよう、どの親にもない行だけを対象とする。
export const stagedLines = (file: string): Set<number> => {
  const [first = new Set<number>(), ...rest] = [[], ...mergeHeads().map((head) => [head])].map((parent) =>
    parseChangedLines(
      git(["--literal-pathspecs", "diff", "--cached", "--no-color", "--no-ext-diff", "--no-textconv", "-U0", ...parent, "--", file]),
    ),
  );
  return new Set([...first].filter((line) => rest.every((lines) => lines.has(line))));
};
