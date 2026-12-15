import { basename, resolve } from "node:path";

const SEPARATORS = new Set([";", "&", "|", "(", ")"]);
const RESERVED = new Set(["if", "then", "elif", "else", "while", "until", "do", "{", "!", "time"]);
const GIT_PREFIXES = new Set(["env", "command", "sudo"]);
const GIT_OPTIONS_WITH_VALUE = new Set(["-c", "--git-dir", "--work-tree"]);
const ASSIGNMENT = /^[A-Za-z_][A-Za-z_0-9]*=/u;

// シェルの引用符とエスケープを解釈し、コマンドの区切り (; & | と改行) ごとに単語へ分ける。
// 閉じていない引用符は、コマンドの範囲を決められないため、例外にする。
const splitCommands = (text: string): string[][] => {
  const commands: string[][] = [];
  let parts: string[] = [];
  let word = "";
  let inWord = false;
  let index = 0;
  let redirect = "";
  const documents: { delimiter: string; stripTabs: boolean }[] = [];

  const endWord = () => {
    if (inWord) {
      if (redirect === "") {
        parts.push(word);
      } else if (redirect === "<<" || redirect === "<<-") {
        documents.push({ delimiter: word, stripTabs: redirect === "<<-" });
      }
      redirect = "";
      word = "";
      inWord = false;
    }
  };
  const endCommand = () => {
    endWord();
    while (RESERVED.has(parts[0] ?? "")) {
      parts.shift();
    }
    if (parts.length > 0) {
      commands.push(parts);
    }
    parts = [];
  };
  const readSingleQuoted = () => {
    const close = text.indexOf("'", index + 1);
    if (close === -1) {
      throw new Error("No closing quotation");
    }
    word += text.slice(index + 1, close);
    inWord = true;
    index = close + 1;
  };
  const readDoubleQuoted = () => {
    let at = index + 1;
    while (at < text.length && text.charAt(at) !== '"') {
      const next = text.charAt(at + 1);
      if (text.charAt(at) === "\\" && (next === '"' || next === "\\")) {
        word += next;
        at += 2;
      } else {
        word += text.charAt(at);
        at += 1;
      }
    }
    if (at >= text.length) {
      throw new Error("No closing quotation");
    }
    inWord = true;
    index = at + 1;
  };
  const readRedirect = () => {
    if (/^\d+$/u.test(word)) {
      word = "";
      inWord = false;
    }
    endWord();
    redirect = /^(?:<<<|<<-?|<>|<&|&>>?|>&|>\||>>?)/u.exec(text.slice(index))?.[0] ?? text.charAt(index);
    index += redirect.length;
  };
  const skipDocuments = () => {
    for (const { delimiter, stripTabs } of documents) {
      while (index < text.length) {
        const end = text.indexOf("\n", index);
        const line = text.slice(index, end === -1 ? text.length : end);
        index = end === -1 ? text.length : end + 1;
        if ((stripTabs ? line.replace(/^\t+/u, "") : line) === delimiter) {
          break;
        }
      }
    }
    documents.length = 0;
  };
  const readEscaped = () => {
    if (index + 1 >= text.length) {
      throw new Error("No escaped character");
    }
    const escaped = text.charAt(index + 1);
    if (escaped !== "\n") {
      word += escaped;
      inWord = true;
    }
    index += 2;
  };

  while (index < text.length) {
    const char = text.charAt(index);
    if (char === "'") {
      readSingleQuoted();
    } else if (char === '"') {
      readDoubleQuoted();
    } else if (char === "\\") {
      readEscaped();
    } else if (char === "#" && !inWord) {
      const end = text.indexOf("\n", index);
      index = end === -1 ? text.length : end;
    } else if (char === "\n") {
      endCommand();
      index += 1;
      skipDocuments();
    } else if (/\s/u.test(char)) {
      endWord();
      index += 1;
    } else if (char === "<" || char === ">" || (char === "&" && text[index + 1] === ">")) {
      readRedirect();
    } else if (SEPARATORS.has(char)) {
      endCommand();
      index += 1;
    } else {
      word += char;
      inWord = true;
      index += 1;
    }
  }
  endCommand();
  return commands;
};

const gitIndexOf = (parts: string[]): number | undefined => {
  const [head = ""] = parts;
  if (basename(head) === "git") {
    return 0;
  }
  if (GIT_PREFIXES.has(basename(head)) || ASSIGNMENT.test(head)) {
    const index = parts.findIndex((part) => basename(part) === "git");
    return index === -1 ? undefined : index;
  }
  return undefined;
};

// ステージ済みの差分を変えない git のサブコマンド。これ以外を commit の前に実行すると、確認する差分が確定しない。
const READ_ONLY_SUBCOMMANDS = new Set(["status", "diff", "log", "show", "branch", "rev-parse", "ls-files", "remote", "fetch"]);

export type CommitCall = { cwd: string; args: string[]; changesIndexBefore: boolean };

export const commitCall = (text: string, startDir: string): CommitCall | undefined => {
  let cwd = startDir;
  let changesIndexBefore = false;
  let commit: CommitCall | undefined;
  for (const parts of splitCommands(text)) {
    const [head, directory] = parts;
    const gitAt = gitIndexOf(parts);
    if (head === "cd" && directory !== undefined) {
      cwd = resolve(cwd, directory);
    } else if (gitAt !== undefined) {
      let gitCwd = cwd;
      let index = gitAt + 1;
      while (index < parts.length) {
        const option = parts[index] ?? "";
        const value = parts[index + 1];
        if (option === "-C" && value !== undefined) {
          gitCwd = resolve(gitCwd, value);
          index += 2;
        } else if (GIT_OPTIONS_WITH_VALUE.has(option) && value !== undefined) {
          index += 2;
        } else if (option.startsWith("-")) {
          index += 1;
        } else {
          break;
        }
      }
      const subcommand = parts[index];
      if (subcommand === undefined || READ_ONLY_SUBCOMMANDS.has(subcommand)) {
        continue;
      }
      if (commit !== undefined) {
        throw new Error("コミット後に別の Git 操作がある。コマンドを分けて実行する。");
      }
      if (subcommand === "commit") {
        commit = { args: parts.slice(index + 1), changesIndexBefore, cwd: gitCwd };
      } else {
        changesIndexBefore = true;
      }
    }
  }
  return commit;
};

const COMMIT_OPTIONS_WITH_VALUE = new Set([
  "-m",
  "--message",
  "-F",
  "--file",
  "-c",
  "--reuse-message",
  "-C",
  "--reedit-message",
  "--author",
  "--date",
  "--cleanup",
  "-t",
  "--template",
  "--trailer",
  "--fixup",
  "--squash",
]);
const UNSUPPORTED_COMMIT_OPTIONS = new Set([
  "-a",
  "--all",
  "-o",
  "--only",
  "-i",
  "--include",
  "--",
  "--interactive",
  "--patch",
  "-p",
  "--pathspec-file-nul",
  "--pathspec-from-file",
]);

// ステージ済みの差分以外をコミットする指定は、確認した差分と実際のコミットが一致しなくなるため、対象外にする。
export const unsupportedCommitArg = (args: string[]): string | undefined => {
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index] ?? "";
    if (!arg.startsWith("-") || arg === "-") {
      return "パス指定";
    }
    if (arg.startsWith("--")) {
      const option = arg.split("=")[0] ?? "";
      if (UNSUPPORTED_COMMIT_OPTIONS.has(option)) {
        return option;
      }
      if (COMMIT_OPTIONS_WITH_VALUE.has(arg)) {
        index += 1;
      }
    } else {
      for (let at = 1; at < arg.length; at += 1) {
        const option = `-${arg.charAt(at)}`;
        if (UNSUPPORTED_COMMIT_OPTIONS.has(option)) {
          return option;
        }
        if (option === "-S") {
          break;
        }
        if (COMMIT_OPTIONS_WITH_VALUE.has(option)) {
          if (at === arg.length - 1) {
            index += 1;
          }
          break;
        }
      }
    }
  }
  return undefined;
};
