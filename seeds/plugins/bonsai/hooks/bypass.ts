import { basename } from "node:path";
import { splitCommands } from "./shell.ts";

const SHELLS = new Set(["bash", "sh", "zsh"]);
const PREFIXES = new Set(["env", "command", "sudo", "export", "nohup", "exec"]);
const ASSIGNMENT = /^[A-Za-z_][A-Za-z_0-9]*=/u;
const LEFTHOOK_SKIP = /^(?:LEFTHOOK=(?:0|false)$|LEFTHOOK_EXCLUDE=.)/u;
const HOOKS_PATH = /^core\.hookspath(?:=|$)/iu;
const GIT_OPTIONS_WITH_VALUE = new Set(["-C", "-c", "--config-env", "--git-dir", "--namespace", "--work-tree"]);
const COMMIT_OPTIONS_WITH_VALUE = new Set([
  "--author", "--cleanup", "--date", "--file", "--fixup", "--message", "--pathspec-from-file",
  "--reedit-message", "--reuse-message", "--squash", "--template", "--trailer",
]);
// git は、ほかと区別できる長さまで省略したオプションも受け付ける。
const NO_VERIFY = /^--no-v(?:e(?:r(?:i(?:fy?)?)?)?)?$/u;

const hasShortNoVerify = (arg: string): boolean => {
  for (const option of arg.slice(1)) {
    if (option === "n") {
      return true;
    }
    if ("mFcCtSu".includes(option)) {
      return false;
    }
  }
  return false;
};

const takesNext = (arg: string): boolean => COMMIT_OPTIONS_WITH_VALUE.has(arg) || /^-[a-zA-Z]*[mFcCt]$/u.test(arg);

const skipsVerification = (subcommand: string, args: string[]): boolean => {
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index] ?? "";
    if (arg === "--") {
      return false;
    }
    if (NO_VERIFY.test(arg)) {
      return true;
    }
    if (subcommand === "commit") {
      if (/^-[a-zA-Z]/u.test(arg) && hasShortNoVerify(arg)) {
        return true;
      }
      if (takesNext(arg)) {
        index += 1;
      }
    }
  }
  return false;
};

const gitBypass = (args: string[]): string | undefined => {
  let index = 0;
  while (args[index]?.startsWith("-") === true) {
    const option = args[index] ?? "";
    const value = args[index + 1] ?? "";
    if ((option === "-c" || option === "--config-env") && HOOKS_PATH.test(value)) {
      return "core.hooksPath";
    }
    index += GIT_OPTIONS_WITH_VALUE.has(option) ? 2 : 1;
  }
  const subcommand = args[index] ?? "";
  const rest = args.slice(index + 1);
  if (subcommand === "config") {
    const key = rest.findIndex((arg) => HOOKS_PATH.test(arg));
    return key !== -1 && rest[key + 1] !== undefined ? "core.hooksPath" : undefined;
  }
  return skipsVerification(subcommand, rest) ? "--no-verify" : undefined;
};

export const findBypass = (command: string): string | undefined => {
  for (const words of splitCommands(command)) {
    let index = 0;
    while (PREFIXES.has(basename(words[index] ?? "")) || ASSIGNMENT.test(words[index] ?? "")) {
      if (LEFTHOOK_SKIP.test(words[index] ?? "")) {
        return words[index];
      }
      index += 1;
    }
    const program = basename(words[index] ?? "");
    const args = words.slice(index + 1);
    const script = args.findIndex((arg) => /^-[a-z]*c$/u.test(arg));
    let found: string | undefined;
    if (program === "git") {
      found = gitBypass(args);
    } else if (SHELLS.has(program) && script !== -1) {
      found = findBypass(args[script + 1] ?? "");
    }
    if (found !== undefined) {
      return found;
    }
  }
  return undefined;
};
