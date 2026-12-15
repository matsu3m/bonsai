import { CHUNK_LIMIT, buildChunks, collectFiles, hasCandidates, renderChunk } from "./chunks.ts";
import type { Chunk, Part } from "./chunks.ts";
import { KINDS, PROFILES } from "./profiles.ts";
import { checkCoverage, isAnswerLine, parseAnswer } from "./answers.ts";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { runAgent, runLimited } from "./runner.ts";
import type { Kind } from "./profiles.ts";
import { gitText, sha256 } from "./git.ts";
import { join } from "node:path";
import { loadNgWords } from "./ng-words.ts";

type ManifestChunk = { id: string; kind: Kind; parts: Part[]; chunkFile: string; promptFile: string; answerFile: string };
type Manifest = { head: string; chunks: ManifestChunk[] };

const field = (value: unknown, key: string): unknown =>
  typeof value === "object" && value !== null ? Reflect.get(value, key) : undefined;

const reviewDirectory = (root: string): string =>
  join(gitText(root, "rev-parse", "--absolute-git-dir"), "bonsai", "review");

// コミットがまだないリポジトリでは、HEAD を解決できない。
const headOf = (root: string): string => {
  try {
    return gitText(root, "rev-parse", "HEAD");
  } catch {
    return "none";
  }
};

const revision = (root: string): string =>
  sha256(headOf(root) + ":" + gitText(root, "write-tree"));

const neededChunks = (root: string) => {
  const files = collectFiles(root);
  const byPath = new Map(files.map((file) => [file.path, file]));
  const all = buildChunks(files, CHUNK_LIMIT);
  const needed = all.filter((chunk) => hasCandidates(chunk, byPath));
  return { byPath, needed, skipped: all.length - needed.length };
};

export const planReview = (root: string) => {
  const head = revision(root);
  const directory = reviewDirectory(root);
  rmSync(directory, { force: true, recursive: true });
  mkdirSync(directory, { mode: 0o700, recursive: true });
  const { byPath, needed, skipped } = neededChunks(root);
  const ngWords = loadNgWords();
  const chunks = needed.map((chunk: Chunk): ManifestChunk => {
    const chunkFile = join(directory, `${chunk.id}.txt`);
    const promptFile = join(directory, `${chunk.id}.prompt.md`);
    const answerFile = join(directory, `${chunk.id}.answer.txt`);
    writeFileSync(chunkFile, renderChunk(chunk, byPath));
    const template = readFileSync(new URL(PROFILES[chunk.kind].template, import.meta.url), "utf8");
    const prompt = template.replace("{{ngWords}}", () => ngWords).replace("{{chunk}}", () => renderChunk(chunk, byPath));
    writeFileSync(promptFile, prompt);
    return { answerFile, chunkFile, id: chunk.id, kind: chunk.kind, parts: chunk.parts, promptFile };
  });
  writeFileSync(join(directory, "manifest.json"), JSON.stringify({ chunks, head }, null, 2));
  return { chunks: chunks.map(({ answerFile, id, promptFile }) => ({ answerFile, id, promptFile })), skipped };
};

const toNumbers = (value: unknown): number[] | undefined =>
  Array.isArray(value) && value.every((item) => typeof item === "number") ? value : undefined;

const toPart = (value: unknown): Part | undefined => {
  const path = field(value, "path");
  const assigned = toNumbers(field(value, "assigned"));
  if (typeof path !== "string" || assigned === undefined) {
    return undefined;
  }
  return { assigned, path };
};

const toChunk = (value: unknown): ManifestChunk | undefined => {
  const parts = field(value, "parts");
  const kind = KINDS.find((candidate) => candidate === field(value, "kind"));
  const [id, chunkFile, promptFile, answerFile] = ["id", "chunkFile", "promptFile", "answerFile"].map((key) =>
    field(value, key),
  );
  if (
    !Array.isArray(parts) ||
    kind === undefined ||
    typeof id !== "string" ||
    typeof chunkFile !== "string" ||
    typeof promptFile !== "string" ||
    typeof answerFile !== "string"
  ) {
    return undefined;
  }
  const converted = parts.map((part) => toPart(part));
  const valid = converted.filter((part) => part !== undefined);
  return valid.length === converted.length ? { answerFile, chunkFile, id, kind, parts: valid, promptFile } : undefined;
};

const readManifest = (directory: string): Manifest | undefined => {
  try {
    const raw: unknown = JSON.parse(readFileSync(join(directory, "manifest.json"), "utf8"));
    const head = field(raw, "head");
    const items = field(raw, "chunks");
    if (typeof head !== "string" || !Array.isArray(items)) {
      return undefined;
    }
    const converted = items.map((item) => toChunk(item));
    const chunks = converted.filter((chunk) => chunk !== undefined);
    return chunks.length === converted.length ? { chunks, head } : undefined;
  } catch {
    return undefined;
  }
};

type VerifyResult = { ok: boolean; report: string[]; failed: string[] };

export const verifyReview = (root: string): VerifyResult => {
  const directory = reviewDirectory(root);
  const verifiedFile = join(directory, "verified");
  rmSync(verifiedFile, { force: true });
  const manifest = readManifest(directory);
  if (manifest === undefined) {
    return { failed: [], ok: false, report: ["確認の計画がない。先に plan を実行する。"] };
  }
  if (manifest.head !== revision(root)) {
    return { failed: [], ok: false, report: ["計画後に HEAD またはステージ済みの内容が変わった。plan からやり直す。"] };
  }
  const report: string[] = [];
  const findings: string[] = [];
  const failed: string[] = [];
  let ok = true;
  for (const chunk of manifest.chunks) {
    if (!existsSync(chunk.answerFile)) {
      ok = false;
      failed.push(chunk.id);
      report.push(`まとまり ${chunk.id}: NG (答えのファイルがない)`);
    } else {
      const { entries, errors } = parseAnswer(readFileSync(chunk.answerFile, "utf8"), chunk.kind);
      const problems = [...errors, ...checkCoverage(chunk.parts, entries)];
      if (problems.length > 0) {
        ok = false;
        failed.push(chunk.id);
        report.push(`まとまり ${chunk.id}: NG`, ...problems.map((problem) => `  ${problem}`));
      } else {
        report.push(`まとまり ${chunk.id}: OK`);
      }
      for (const entry of entries) {
        if (entry.verdict === "delete" || entry.verdict === "rewrite") {
          findings.push(`${entry.path}:${entry.start}-${entry.end} ${entry.verdict} ${entry.reason ?? ""}`);
        }
      }
    }
  }
  if (ok) {
    writeFileSync(verifiedFile, manifest.head);
  }
  if (findings.length > 0) {
    report.push("", "指摘:", ...findings);
  }
  return { failed, ok, report };
};

const MAX_ATTEMPTS = 2;

type PlannedChunk = { answerFile: string; id: string; promptFile: string };

// モデルの出力には前置きやコードの囲みが混ざるため、答えの書式に合う行だけを保存する。
const judgeChunk = async (chunk: PlannedChunk): Promise<string | undefined> => {
  try {
    const answer = await runAgent(readFileSync(chunk.promptFile, "utf8"));
    writeFileSync(chunk.answerFile, answer.split("\n").filter((line) => isAnswerLine(line)).join("\n"));
    return undefined;
  } catch (error) {
    return `まとまり ${chunk.id}: 実行に失敗した (${error instanceof Error ? error.message : String(error)})`;
  }
};

// 計画を作り、まとまりごとに別のプロセスで判定させ、答えを検査する。NG のまとまりだけを、やり直す。
export const reviewAll = async (root: string): Promise<{ ok: boolean; report: string[] }> => {
  const { chunks } = planReview(root);
  const errors: string[] = [];
  let pending = chunks;
  let result = verifyReview(root);
  for (let attempt = 1; attempt <= MAX_ATTEMPTS && pending.length > 0; attempt += 1) {
    // oxlint-disable-next-line eslint/no-await-in-loop -- 前の試行の検査の結果で、やり直すまとまりが決まるため。
    const outcomes = await runLimited(pending, judgeChunk);
    errors.push(...outcomes.filter((outcome) => outcome !== undefined));
    result = verifyReview(root);
    const { failed } = result;
    pending = chunks.filter((chunk) => failed.includes(chunk.id));
  }
  return { ok: result.ok, report: [...errors, ...result.report] };
};

// コメントの候補があるのに、確認が完了していないコミットは、承認させない。
export const reviewGap = (root: string): string | undefined => {
  if (neededChunks(root).needed.length === 0) {
    return undefined;
  }
  const verifiedFile = join(reviewDirectory(root), "verified");
  const verified = existsSync(verifiedFile) && readFileSync(verifiedFile, "utf8") === revision(root);
  return verified ? undefined : "コメントの確認が完了していない。review を実行して確認し、成功してから approve を実行する。";
};
