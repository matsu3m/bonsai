import { spawn } from "node:child_process";
import { tmpdir } from "node:os";

const TIMEOUT_MS = 180_000;
const CONCURRENCY = 4;

const commandOf = () => {
  const file = process.env.BONSAI_REVIEW_COMMAND;
  if (!file) {
    throw new Error("Use plan and verify or set BONSAI_REVIEW_COMMAND to an approved executable");
  }
  return { args: [], file };
};

export const runAgent = (prompt: string): Promise<string> =>
  new Promise((resolve, reject) => {
    const { args, file } = commandOf();
    const child = spawn(file, args, { cwd: tmpdir(), stdio: ["pipe", "pipe", "pipe"] });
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
        // oxlint-disable-next-line eslint/no-await-in-loop -- 1 つのワーカーが、割り当てられたタスクを順に処理するため。
        results[index] = await task(item);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, worker));
  return results;
};
