import { existsSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const git = (args: string[]): string =>
  execFileSync("git", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] });

export type Hunk = { oldStart: number; oldCount: number; newStart: number; newCount: number };

const parseHunks = (diff: string): Hunk[] =>
  [...diff.matchAll(/^@@ -(?<oldStart>\d+)(?:,(?<oldCount>\d+))? \+(?<newStart>\d+)(?:,(?<newCount>\d+))? @@/gmu)].map(({ groups }) => ({
    newCount: Number(groups?.newCount ?? 1),
    newStart: Number(groups?.newStart),
    oldCount: Number(groups?.oldCount ?? 1),
    oldStart: Number(groups?.oldStart),
  }));

const addedLines = ({ newCount, newStart }: Hunk): number[] => Array.from({ length: newCount }, (_, index) => newStart + index);

// 差分を取れないファイル (未追跡など) は、全行を対象にするため null を返す。
export const changedLines = (file: string, base: string): Set<number> | null => {
  try {
    const diff = git(["diff", "--no-color", "-U0", base, "--", file]);
    if (diff !== "") {
      return new Set(parseHunks(diff).flatMap((hunk) => addedLines(hunk)));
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

const renamedFrom = (parent: string, file: string): string => {
  const fields = git(["diff", "--cached", "-M", "--diff-filter=R", "--name-status", "-z", parent]).split("\0");
  const index = fields.findIndex((field, at) => at % 3 === 2 && field === file);
  return index === -1 ? file : (fields[index - 1] ?? file);
};

const head = (): string => {
  try {
    return git(["rev-parse", "--verify", "HEAD"]).trim();
  } catch {
    return git(["hash-object", "-t", "tree", "--stdin"]).trim();
  }
};

// merge で取り込むブランチ側の変更を検査しないよう、どの親にもない行だけを対象とする。
export const stagedLines = (file: string, related: (hunk: Hunk, before: string) => number[] = () => []): Set<number> => {
  const [first = new Set<number>(), ...rest] = [head(), ...mergeHeads()].map((parent) => {
    const before = renamedFrom(parent, file);
    const hunks = parseHunks(
      git(["--literal-pathspecs", "diff", "--cached", "-M", "--no-color", "--no-ext-diff", "--no-textconv", "-U0", parent, "--", before, file]),
    );
    const source = hunks.some(({ oldCount }) => oldCount > 0) ? git(["show", `${parent}:${before}`]) : "";
    return new Set(hunks.flatMap((hunk) => [...addedLines(hunk), ...related(hunk, source)]));
  });
  return new Set([...first].filter((line) => rest.every((lines) => lines.has(line))));
};
