import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";

export const git = (cwd: string, ...args: string[]): Buffer =>
  execFileSync("git", args, { cwd, maxBuffer: 256 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });

export const gitText = (cwd: string, ...args: string[]): string => git(cwd, ...args).toString("utf8").trim();

export const sha256 = (data: Buffer | string): string => createHash("sha256").update(data).digest("hex");
