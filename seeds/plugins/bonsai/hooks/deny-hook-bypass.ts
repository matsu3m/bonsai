import { findBypass } from "./bypass.ts";
import { readFileSync } from "node:fs";

const field = (value: unknown, key: string): unknown =>
  typeof value === "object" && value !== null ? Reflect.get(value, key) : undefined;

const command = field(field(JSON.parse(readFileSync(0, "utf8")), "tool_input"), "command");
let bypass: string | undefined;
try {
  bypass = typeof command === "string" ? findBypass(command) : undefined;
} catch {
  // 解析できないだけのコマンドまで拒否すると、Git と無関係な作業が止まってしまうため、許可する。
}
if (bypass !== undefined) {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: `${bypass} による Git フックの回避は禁止されている。検査の指摘を修正してから、通常の方法で実行する。検査自体に問題がある場合は、回避せずにユーザーに報告する。`,
      },
    }),
  );
}
