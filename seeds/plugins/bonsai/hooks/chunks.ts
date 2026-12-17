import { KINDS, PROFILES } from "./profiles.ts";
import type { Kind } from "./profiles.ts";
import { existsSync, readFileSync } from "node:fs";
import { git, gitText } from "./git.ts";
import { addedLines } from "./diff.ts";
import { join } from "node:path";

export type FileEntry = { path: string; kind: Kind; added: number[]; lines: string[] };
export type Part = { path: string; assigned: number[] };
export type Chunk = { id: string; kind: Kind; parts: Part[] };

export const CHUNK_LIMIT = 200;
const CONTEXT = 50;

const mergeHeads = (root: string): string[] => {
  const path = join(gitText(root, "rev-parse", "--absolute-git-dir"), "MERGE_HEAD");
  return existsSync(path) ? readFileSync(path, "utf8").split("\n").filter((line) => line !== "") : [];
};

// merge では取り込むブランチ側の変更を判定させないため、すべての親に対して追加された行だけを残す。
const stagedAddedLines = (root: string, parents: string[][], path: string): number[] => {
  const [first, ...rest] = parents.map((parent) =>
    addedLines(
      git(root, "--literal-pathspecs", "diff", "--cached", "--no-textconv", "-U0", "--no-color", "--no-ext-diff", ...parent, "--", path).toString("utf8"),
    ),
  );
  return (first ?? []).filter((number) => rest.every((lines) => lines.includes(number)));
};

// バイナリを除き、ステージ済みの差分で、コメントの候補になり得る行を追加または変更したファイルを返す。
// 空行などを担当行に含めると、モデルが数え漏らして検査に失敗しやすくなるため、担当行を候補になり得る行に絞る。
export const collectFiles = (root: string): FileEntry[] => {
  const parents = [[], ...mergeHeads(root).map((head) => [head])];
  const names = git(root, "diff", "--cached", "--ignore-submodules=all", "--name-only", "--diff-filter=AMR", "-z")
    .toString("utf8")
    .split("\0")
    .filter((name) => name !== "");
  const files: FileEntry[] = [];
  for (const path of names) {
    const content = git(root, "show", `:${path}`);
    if (!content.subarray(0, 8000).includes(0)) {
      const lines = content.toString("utf8").split("\n");
      const kind = KINDS.find((candidate) => PROFILES[candidate].matches(path));
      const hint = kind === undefined ? undefined : PROFILES[kind].hint;
      const added = stagedAddedLines(root, parents, path).filter((number) => hint === undefined || hint.test(lines[number - 1] ?? ""));
      if (kind !== undefined && added.length > 0) {
        files.push({ added, kind, lines, path });
      }
    }
  }
  return files;
};

const chunkParts = (files: FileEntry[], limit: number): Part[][] => {
  const groups: Part[][] = [];
  let parts: Part[] = [];
  let size = 0;
  const close = () => {
    if (parts.length > 0) {
      groups.push(parts);
      parts = [];
      size = 0;
    }
  };
  for (const file of files) {
    for (let start = 0; start < file.added.length; start += limit) {
      const assigned = file.added.slice(start, start + limit);
      if (size + assigned.length > limit) {
        close();
      }
      parts.push({ assigned, path: file.path });
      size += assigned.length;
    }
  }
  close();
  return groups;
};

// 追加行を、種類ごとに、ファイルの順に limit 行ずつのまとまりへ分ける。小さいファイルは 1 つのまとまりにまとめる。
export const buildChunks = (files: FileEntry[], limit: number): Chunk[] =>
  KINDS.flatMap((kind) =>
    chunkParts(
      files.filter((file) => file.kind === kind),
      limit,
    ).map((parts) => ({ kind, parts })),
  ).map((chunk, index) => ({ ...chunk, id: String(index + 1).padStart(3, "0") }));

export const hasCandidates = (chunk: Chunk, files: Map<string, FileEntry>): boolean => {
  const { hint } = PROFILES[chunk.kind];
  return (
    hint === undefined ||
    chunk.parts.some((part) => part.assigned.some((number) => hint.test(files.get(part.path)?.lines[number - 1] ?? "")))
  );
};

export const renderChunk = (chunk: Chunk, files: Map<string, FileEntry>): string => {
  const output: string[] = [];
  for (const part of chunk.parts) {
    const lines = files.get(part.path)?.lines ?? [];
    const assigned = new Set(part.assigned);
    const visible = new Set<number>();
    for (const number of part.assigned) {
      for (let near = number - CONTEXT; near <= number + CONTEXT; near += 1) {
        if (near >= 1 && near <= lines.length) {
          visible.add(near);
        }
      }
    }
    output.push(`## ${part.path}`);
    let last = 0;
    for (const number of [...visible].toSorted((a, b) => a - b)) {
      if (last !== 0 && number !== last + 1) {
        output.push("...");
      }
      output.push(`${assigned.has(number) ? ">" : " "} ${String(number).padStart(5)} | ${lines[number - 1] ?? ""}`);
      last = number;
    }
    output.push("");
  }
  return output.join("\n");
};
