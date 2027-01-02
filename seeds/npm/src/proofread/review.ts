import { CHUNK_LIMIT, buildChunks, collectFiles, hasCandidates, renderChunk } from "./chunks.ts";
import { checkCoverage, isAnswerLine, parseAnswer } from "./answers.ts";
import { runAgent, runLimited } from "./runner.ts";
import type { Chunk } from "./chunks.ts";
import { PROFILES } from "./profiles.ts";
import type { Reviewer } from "./runner.ts";
import { loadNgWords } from "./ng-words.ts";
import { readFileSync } from "node:fs";

const MAX_ATTEMPTS = 2;

export const reviewStaged = async (root: string, reviewer: Reviewer): Promise<string[]> => {
  const files = collectFiles(root);
  const byPath = new Map(files.map((file) => [file.path, file]));
  const ngWords = loadNgWords();
  const judge = async (chunk: Chunk, attempt = 1): Promise<string[]> => {
    const template = readFileSync(new URL(PROFILES[chunk.kind].template, import.meta.url), "utf8");
    const prompt = template.replace("{{ngWords}}", () => ngWords).replace("{{chunk}}", () => renderChunk(chunk, byPath));
    const output = await runAgent(reviewer, prompt);
    const answer = output.split("\n").filter((line) => isAnswerLine(line)).join("\n");
    const { entries, errors } = parseAnswer(answer, chunk.kind);
    const problems = [...errors, ...checkCoverage(chunk.parts, entries)];
    if (problems.length > 0) {
      if (attempt < MAX_ATTEMPTS) {
        return judge(chunk, attempt + 1);
      }
      throw new Error(`Incomplete proofreading results\n${problems.join("\n")}`);
    }
    return entries
      .filter(({ verdict }) => verdict === "delete" || verdict === "rewrite")
      .map(({ end, path, reason, start, verdict }) => `${path}:${start}-${end} ${verdict} ${reason}`);
  };
  const chunks = buildChunks(files, CHUNK_LIMIT).filter((chunk) => hasCandidates(chunk, byPath));
  const findings = await runLimited(chunks, (chunk) => judge(chunk));
  return findings.flat();
};
