import { commitCall, unsupportedCommitArg } from "./commands.ts";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { git, gitText, sha256 } from "./git.ts";
import { planReview, reviewAll, reviewGap, verifyReview } from "./review.ts";
import { join } from "node:path";

type HookInput = { command: string; cwd: string; sessionId: string };

const field = (value: unknown, key: string): unknown =>
  typeof value === "object" && value !== null ? Reflect.get(value, key) : undefined;

const parseInput = (text: string): HookInput | undefined => {
  const event: unknown = JSON.parse(text);
  const command = field(field(event, "tool_input"), "command");
  const cwd = field(event, "cwd");
  const sessionId = field(event, "session_id");
  if (
    field(event, "tool_name") !== "Bash" ||
    typeof command !== "string" ||
    typeof cwd !== "string" ||
    typeof sessionId !== "string"
  ) {
    return undefined;
  }
  return { command, cwd, sessionId };
};

// 確認後にステージ済みの内容が変わった際に確認済みとして通さないようにするため、承認は差分のハッシュとセッションごとに記録する。
const reviewKey = (cwd: string, sessionId: string) => {
  const root = gitText(cwd, "rev-parse", "--show-toplevel");
  const diff = git(root, "diff", "--cached", "--binary", "--full-index", "--no-ext-diff", "--no-textconv");
  const stateDirectory = join(gitText(root, "rev-parse", "--absolute-git-dir"), "bonsai", "pre-commit");
  mkdirSync(stateDirectory, { mode: 0o700, recursive: true });
  return { diff, digest: sha256(diff), root, statePath: join(stateDirectory, sha256(sessionId)) };
};

const deny = (reason: string) => {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: reason },
    }),
  );
};

const shellQuote = (value: string): string => `'${value.replaceAll("'", `'\\''`)}'`;

// 指示の文面は、編集の頻度が高いため、コードから分ける。
const reviewInstruction = (root: string, sessionId: string): string => {
  const command = (...args: string[]) => ["node", shellQuote(import.meta.filename), ...args].join(" ");
  const external = process.env.BONSAI_REVIEW_COMMAND;
  const template = external ? "instruction.md" : "instruction-local.md";
  return readFileSync(new URL(template, import.meta.url), "utf8")
    .replaceAll("{{reviewCommand}}", command(external ? "review" : "plan"))
    .replaceAll("{{approveCommand}}", command("approve", shellQuote(sessionId)))
    .replaceAll("{{verifyCommand}}", command("verify"))
    .replaceAll("{{root}}", root);
};

const runHook = () => {
  const input = parseInput(readFileSync(0, "utf8"));
  if (input === undefined) {
    return;
  }
  let call: ReturnType<typeof commitCall>;
  try {
    call = commitCall(input.command, input.cwd);
  } catch (error) {
    deny(`コミット操作を解析できない: ${error instanceof Error ? error.message : String(error)}`);
    return;
  }
  if (call === undefined) {
    return;
  }
  if (call.changesIndexBefore) {
    deny(
      "同じコマンドの中で、commit の前にステージを変えているため、確認する差分が確定しない。ステージと git commit を別のコマンドで実行する。",
    );
    return;
  }
  const unsupported = unsupportedCommitArg(call.args);
  if (unsupported !== undefined) {
    deny(`${unsupported} は対象外。変更を明示的にステージしてから git commit を実行する。`);
    return;
  }
  try {
    const { diff, digest, root, statePath } = reviewKey(call.cwd, input.sessionId);
    const reviewed = existsSync(statePath) && readFileSync(statePath, "utf8") === digest;
    if (diff.length > 0 && !reviewed) {
      deny(reviewInstruction(root, input.sessionId));
    }
  } catch (error) {
    deny(`コミット対象の差分を取得できない: ${error instanceof Error ? error.message : String(error)}`);
  }
};

const runPlan = (): number => {
  const root = gitText(process.cwd(), "rev-parse", "--show-toplevel");
  process.stdout.write(`${JSON.stringify(planReview(root), null, 2)}\n`);
  return 0;
};

const runVerify = (): number => {
  const root = gitText(process.cwd(), "rev-parse", "--show-toplevel");
  const { ok, report } = verifyReview(root);
  process.stdout.write(`${report.join("\n")}\n`);
  return ok ? 0 : 1;
};

const runReview = async (): Promise<number> => {
  const root = gitText(process.cwd(), "rev-parse", "--show-toplevel");
  const { ok, report } = await reviewAll(root);
  process.stdout.write(`${report.join("\n")}\n`);
  return ok ? 0 : 1;
};

const runApprove = (sessionId: string): number => {
  const { diff, digest, root, statePath } = reviewKey(process.cwd(), sessionId);
  if (diff.length === 0) {
    console.error("ステージ済みの差分がない。");
    return 1;
  }
  const gap = reviewGap(root);
  if (gap !== undefined) {
    console.error(gap);
    return 1;
  }
  writeFileSync(statePath, digest, { encoding: "ascii" });
  process.stdout.write("現在のステージ済み差分を確認済みとして記録した。\n");
  return 0;
};

const main = async (args: string[]): Promise<number> => {
  const [command, sessionId] = args;
  if (args.length === 0) {
    runHook();
    return 0;
  }
  if (args.length === 1 && command === "review") {
    return runReview();
  }
  if (args.length === 1 && command === "plan") {
    return runPlan();
  }
  if (args.length === 1 && command === "verify") {
    return runVerify();
  }
  if (args.length === 2 && command === "approve" && sessionId !== undefined) {
    return runApprove(sessionId);
  }
  console.error("使い方: cli.ts [review | plan | verify | approve SESSION_ID]");
  return 2;
};

process.exitCode = await main(process.argv.slice(2));
