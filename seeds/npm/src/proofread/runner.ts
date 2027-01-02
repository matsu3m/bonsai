import { spawn } from "node:child_process";
import { tmpdir } from "node:os";

export type Reviewer = "claude" | "codex";

const TIMEOUT_MS = 180_000;
const CONCURRENCY = 4;

const ARGS: Record<Reviewer, string[]> = {
  claude: [
    "-p",
    "--model",
    "fable",
    "--tools",
    "",
    "--strict-mcp-config",
    "--disable-slash-commands",
    "--setting-sources",
    "",
    "--no-session-persistence",
  ],
  codex: [
    "exec",
    "--sandbox",
    "read-only",
    "--disable",
    "shell_tool",
    "--ignore-user-config",
    "--ephemeral",
    "--skip-git-repo-check",
    "-",
  ],
};

export const runAgent = (reviewer: Reviewer, prompt: string): Promise<string> =>
  new Promise((resolve, reject) => {
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")));
    const child = spawn(reviewer, ARGS[reviewer], { cwd: tmpdir(), env, stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error("時間切れ"));
    }, TIMEOUT_MS);
    child.stdout.on("data", (data: Buffer) => {
      stdout += data.toString("utf8");
    });
    child.stderr.on("data", (data: Buffer) => {
      stderr += data.toString("utf8");
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) {
        resolve(stdout);
      } else {
        reject(new Error(`終了コード ${code}: ${stderr.slice(0, 300)}`));
      }
    });
    child.stdin.on("error", () => undefined);
    child.stdin.end(prompt);
  });

export const runLimited = async <Item, Result>(
  items: Item[],
  task: (item: Item) => Promise<Result>,
): Promise<Result[]> => {
  const results: Result[] = [];
  let next = 0;
  const worker = async () => {
    for (let index = next; index < items.length; index = next) {
      next += 1;
      const item = items[index];
      if (item !== undefined) {
        // oxlint-disable-next-line eslint/no-await-in-loop -- 同時に実行する数をワーカーの数で制限するため、ワーカー内の逐次実行は意図どおりである。
        results[index] = await task(item);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, worker));
  return results;
};
