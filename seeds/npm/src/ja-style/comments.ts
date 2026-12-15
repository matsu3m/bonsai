// offset は、text が元の行の何桁目から始まるかを表す。
export type CommentLine = { number: number; text: string; offset: number };
export type CommentBlock = CommentLine[];
type CStyleSyntax = "c" | "js" | "go" | "rust" | "sql" | "css";
export type CommentSyntax = CStyleSyntax | "hash" | "python" | "html";

const prefixLength = (pattern: RegExp, text: string): number => pattern.exec(text)?.[0].length ?? 0;

const isLineComment = (syntax: CStyleSyntax, ch: string, next: string | undefined): boolean => {
  if (syntax === "css") {
    return false;
  }
  return syntax === "sql" ? ch === "-" && next === "-" : ch === "/" && next === "/";
};

const jsRegexEnd = (source: string, start: number): number => {
  // 除算と区別するため、式の開始位置にあるスラッシュだけを正規表現の候補とする。
  const before = source.slice(0, start).trimEnd();
  if (!/(?:^|[=(:,;!?&|{[~]|=>|\b(?:return|throw|case|yield|await))$/u.test(before)) {
    return start + 1;
  }
  let inClass = false;
  for (let at = start + 1; at < source.length; at += 1) {
    const ch = source.charAt(at);
    if (ch === "\n" || ch === "\r") {
      break;
    }
    if (ch === "\\") {
      at += 1;
    } else if (ch === "[") {
      inClass = true;
    } else if (ch === "]") {
      inClass = false;
    } else if (ch === "/" && !inClass) {
      return at + 1;
    }
  }
  return start + 1;
};

const scanCStyle = (source: string, syntax: CStyleSyntax, stringStarts?: Set<number>): CommentBlock[] => {
  const blocks: CommentBlock[] = [];
  const { length } = source;
  let line = 1;
  let lineStart = 0;
  let index = 0;
  // 1 つの文章が複数の行コメントにまたがるため、連続する行コメントは 1 つのブロックにまとめる。
  let previous: { block: CommentBlock; endLine: number } | undefined;

  const newline = (at: number) => {
    line += 1;
    lineStart = at + 1;
  };
  const skipQuoted = (quote: string, escapes: boolean, multiline: boolean) => {
    index += 1;
    stringStarts?.add(index);
    while (index < length) {
      const ch = source.charAt(index);
      if (escapes && ch === "\\") {
        if (source[index + 1] === "\n") {
          newline(index + 1);
        }
        index += 2;
      } else if (ch === "\n") {
        if (!multiline) {
          return;
        }
        newline(index);
        index += 1;
      } else if (ch === quote) {
        index += 1;
        return;
      } else {
        index += 1;
      }
    }
  };

  while (index < length) {
    const ch = source.charAt(index);
    const next = source[index + 1];
    if (ch === "\n") {
      newline(index);
      index += 1;
    } else if (isLineComment(syntax, ch, next)) {
      let end = source.indexOf("\n", index);
      if (end === -1) {
        end = length;
      }
      const raw = source.slice(index, end);
      const prefix = prefixLength(syntax === "sql" ? /^--[ ]?/u : /^\/\/[/!]?[ ]?/u, raw);
      const standalone = source.slice(lineStart, index).trim() === "";
      const entry = { number: line, offset: index - lineStart + prefix, text: raw.slice(prefix) };
      if (standalone && previous && previous.endLine === line - 1) {
        previous.block.push(entry);
        previous.endLine = line;
      } else {
        const block = [entry];
        blocks.push(block);
        previous = standalone ? { block, endLine: line } : undefined;
      }
      index = end;
    } else if (ch === "/" && next === "*") {
      const close = source.indexOf("*/", index + 2);
      const end = close === -1 ? length : close + 2;
      const parts = source.slice(index, end).split("\n");
      const startLine = line;
      const startColumn = index - lineStart;
      const block: CommentBlock = parts.map((part, k) => {
        const head = prefixLength(k === 0 ? /^\/\*+[ ]?/u : /^\s*(?:\*(?!\/))?[ ]?/u, part);
        const text = k === parts.length - 1 ? part.slice(head).replace(/\s*\*+\/$/u, "") : part.slice(head);
        return { number: startLine + k, offset: (k === 0 ? startColumn : 0) + head, text };
      });
      blocks.push(block);
      previous = undefined;
      if (parts.length > 1) {
        line += parts.length - 1;
        lineStart = index + source.slice(index, end).lastIndexOf("\n") + 1;
      }
      index = end;
    } else if (syntax === "js" && ch === "/") {
      index = jsRegexEnd(source, index);
    } else if (ch === '"') {
      skipQuoted('"', syntax !== "sql", syntax === "rust");
    } else if (ch === "'") {
      if (syntax === "rust") {
        // 文字リテラルだけを読み飛ばし、ライフタイム ('a) はそのまま進める。
        const literal = /'(?:\\(?:u\{[0-9a-fA-F]+\}|x[0-9a-fA-F]{2}|.)|[^\\'\n])'/uy;
        literal.lastIndex = index;
        index += literal.exec(source)?.[0].length ?? 1;
      } else {
        skipQuoted("'", syntax !== "sql", syntax === "sql");
      }
    } else if (ch === "`" && syntax !== "rust") {
      skipQuoted("`", syntax === "c" || syntax === "js", true);
    } else if (syntax === "rust" && ch === "r" && !/[A-Za-z0-9_]/u.test(source[index - 1] ?? "")) {
      const raw = /r(?<hashes>#*)"/uy;
      raw.lastIndex = index;
      const opened = raw.exec(source);
      if (opened === null) {
        index += 1;
      } else {
        const closing = `"${opened.groups?.hashes ?? ""}`;
        const close = source.indexOf(closing, index + opened[0].length);
        const end = close === -1 ? length : close + closing.length;
        for (let k = index; k < end; k += 1) {
          if (source[k] === "\n") {
            newline(k);
          }
        }
        index = end;
      }
    } else {
      index += 1;
    }
  }
  return blocks;
};

const scanHash = (source: string, syntax: "hash" | "python"): CommentBlock[] => {
  const blocks: CommentBlock[] = [];
  let previous: { block: CommentBlock; endLine: number } | undefined;
  let tripleClose: string | undefined;
  for (const [k, text] of source.split("\n").entries()) {
    const number = k + 1;
    let at = 0;
    let found = -1;
    while (at < text.length) {
      if (tripleClose !== undefined) {
        const close = text.indexOf(tripleClose, at);
        if (close === -1) {
          break;
        }
        at = close + 3;
        tripleClose = undefined;
      } else {
        const ch = text.charAt(at);
        if (syntax === "python" && (text.startsWith('"""', at) || text.startsWith("'''", at))) {
          tripleClose = text.slice(at, at + 3);
          at += 3;
        } else if (ch === '"' || ch === "'") {
          let end = at + 1;
          while (end < text.length && text[end] !== ch) {
            end += text[end] === "\\" && ch === '"' ? 2 : 1;
          }
          at = end + 1;
        } else if (ch === "#" && (at === 0 || /\s/u.test(text.charAt(at - 1)))) {
          found = at;
          break;
        } else {
          at += 1;
        }
      }
    }
    if (found === -1 || (number === 1 && text.startsWith("#!"))) {
      previous = undefined;
    } else {
      const prefix = prefixLength(/^#+[ ]?/u, text.slice(found));
      const entry = { number, offset: found + prefix, text: text.slice(found + prefix) };
      const standalone = text.slice(0, found).trim() === "";
      if (standalone && previous && previous.endLine === number - 1) {
        previous.block.push(entry);
        previous.endLine = number;
      } else {
        const block = [entry];
        blocks.push(block);
        previous = standalone ? { block, endLine: number } : undefined;
      }
    }
  }
  return blocks;
};

const lineStartsOf = (source: string): number[] => {
  const starts = [0];
  for (let at = source.indexOf("\n"); at !== -1; at = source.indexOf("\n", at + 1)) {
    starts.push(at + 1);
  }
  return starts;
};

const scanHtml = (source: string): CommentBlock[] => {
  const starts = lineStartsOf(source);
  return [...source.matchAll(/<!--(?<body>[\s\S]*?)(?:-->|$)/gu)].map((match) => {
    const bodyStart = match.index + "<!--".length;
    const firstLine = starts.findLastIndex((start) => start <= bodyStart);
    return (match.groups?.body ?? "").split("\n").map((part, k) => {
      const head = prefixLength(/^\s*/u, part);
      const column = k === 0 ? bodyStart - (starts[firstLine] ?? 0) : 0;
      return { number: firstLine + k + 1, offset: column + head, text: part.slice(head).trimEnd() };
    });
  });
};

export const scanComments = (source: string, syntax: CommentSyntax, stringStarts?: Set<number>): CommentBlock[] => {
  if (syntax === "hash" || syntax === "python") {
    return scanHash(source, syntax);
  }
  return syntax === "html" ? scanHtml(source) : scanCStyle(source, syntax, stringStarts);
};
