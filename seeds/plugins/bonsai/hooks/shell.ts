const SEPARATORS = new Set([";", "&", "|", "(", ")"]);
const RESERVED = new Set(["if", "then", "elif", "else", "while", "until", "do", "{", "!", "time"]);

// 閉じていない引用符は、コマンドの範囲を決められないため、例外を投げる。
export const splitCommands = (text: string): string[][] => {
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
