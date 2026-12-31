export type RuleId = "fullwidth-paren" | "fullwidth-space" | "space-between" | "desumasu" | "final-period";

export type Issue = { rule: RuleId; column: number; message: string };

type TokenType = "japanese" | "fullwidth" | "alphanumeric" | "code" | "parenOpen" | "parenClose" | "boldOpen" | "boldClose" | "neutral" | "space";

export type Token = { type: TokenType; start: number; end: number; text: string; masked: boolean };

export const JAPANESE = /[ぁ-ゖァ-ヺー々㐀-䶿一-鿿ｦ-ﾟ]/u;
const FULLWIDTH_SYMBOL = /[　-〿・＀-･ﾠ-￯‐-―‘-‟…]/u;
const URL_AT = /https?:\/\/[A-Za-z0-9._~:/?#[\]@!$&'()*+,;=%-]+/uy;
const ALPHANUMERIC = /[A-Za-z0-9]/u;
const BACKTICK_RUN = /`+/gu;

const isSpace = (ch: string | undefined) => ch === " " || ch === "\t" || ch === "　";

const urlLength = (line: string, index: number): number => {
  URL_AT.lastIndex = index;
  return URL_AT.exec(line)?.[0].length ?? 0;
};

export const tokenize = (line: string): Token[] => {
  const tokens: Token[] = [];
  const push = (type: TokenType, start: number, end: number, masked = false) => {
    tokens.push({ end, masked, start, text: line.slice(start, end), type });
  };
  let bold = false;
  let index = 0;
  while (index < line.length) {
    const ch = line.charAt(index);
    if (ch === "\\" && index + 1 < line.length) {
      push("neutral", index, index + 2);
      index += 2;
    } else if (ch === "`") {
      let ticks = 1;
      while (line[index + ticks] === "`") {
        ticks += 1;
      }
      BACKTICK_RUN.lastIndex = index + ticks;
      let close = -1;
      for (let candidate = BACKTICK_RUN.exec(line); candidate; candidate = BACKTICK_RUN.exec(line)) {
        if (candidate[0].length === ticks) {
          close = candidate.index + ticks;
          break;
        }
      }
      if (close === -1) {
        push("neutral", index, index + ticks);
        index += ticks;
      } else {
        push("code", index, close, true);
        index = close;
      }
    } else if (ch === "]" && line[index + 1] === "(") {
      let depth = 0;
      let end = -1;
      for (let j = index + 1; j < line.length; j += 1) {
        if (line[j] === "(") {
          depth += 1;
        } else if (line[j] === ")") {
          depth -= 1;
          if (depth === 0) {
            end = j + 1;
            break;
          }
        }
      }
      if (end === -1) {
        push("neutral", index, index + 1);
        index += 1;
      } else {
        push("neutral", index, end, true);
        index = end;
      }
    } else if (ch === "h" && urlLength(line, index) > 0) {
      const length = urlLength(line, index);
      push("neutral", index, index + length, true);
      index += length;
    } else if (ch === "*" && line[index + 1] === "*") {
      push(bold ? "boldClose" : "boldOpen", index, index + 2);
      bold = !bold;
      index += 2;
    } else if (ch === "(") {
      push("parenOpen", index, index + 1);
      index += 1;
    } else if (ch === ")") {
      push("parenClose", index, index + 1);
      index += 1;
    } else if (isSpace(ch)) {
      let j = index;
      while (isSpace(line[j])) {
        j += 1;
      }
      push("space", index, j);
      index = j;
    } else if (ALPHANUMERIC.test(ch)) {
      let j = index;
      while (ALPHANUMERIC.test(line[j] ?? "")) {
        j += 1;
      }
      push("alphanumeric", index, j);
      index = j;
    } else {
      const codePoint = String.fromCodePoint(line.codePointAt(index) ?? 0);
      if (JAPANESE.test(codePoint)) {
        let j = index;
        for (;;) {
          const next = String.fromCodePoint(line.codePointAt(j) ?? 0);
          if (!JAPANESE.test(next)) {
            break;
          }
          j += next.length;
          if (j >= line.length) {
            break;
          }
        }
        push("japanese", index, j);
        index = j;
      } else {
        push(FULLWIDTH_SYMBOL.test(codePoint) ? "fullwidth" : "neutral", index, index + codePoint.length);
        index += codePoint.length;
      }
    }
  }
  return tokens;
};

const RIGHT_OF_JAPANESE = new Set<TokenType>(["alphanumeric", "code", "parenOpen", "boldOpen"]);
const LEFT_OF_JAPANESE = new Set<TokenType>(["alphanumeric", "code", "parenClose", "boldClose"]);

// かっこと太字の記号は半角文字として扱うが、内側 (開きの直後、閉じの直前) には空白を要求しない。
const needsSpace = (left: TokenType, right: TokenType) =>
  (left === "japanese" && RIGHT_OF_JAPANESE.has(right)) || (right === "japanese" && LEFT_OF_JAPANESE.has(left));

type Gap = { start: number; end: number; missing: boolean };

const spacingGaps = (text: string, tokens: Token[]): Gap[] => {
  const gaps: Gap[] = [];
  const significant = tokens.filter((token) => token.type !== "space");
  for (const [k, a] of significant.entries()) {
    const b = significant[k + 1];
    if (b !== undefined && needsSpace(a.type, b.type)) {
      const between = text.slice(a.end, b.start);
      if (between !== " ") {
        gaps.push({ end: b.start, missing: between === "", start: a.end });
      }
    }
  }
  return gaps;
};

const maskText = (tokens: Token[]) =>
  tokens.map((token) => (token.masked ? " ".repeat(token.text.length) : token.text)).join("");

// 敬体の文末。文中の `ですが、` `ますので、` のような接続も含める。
const DESUMASU =
  /(?:です|ます|でした|ました|ません|でしょう|ましょう|ください|下さい|ございます)(?=$|[。．、，,!！?？)）」』\s])|(?:です|ます)(?:が|ので|けれど|けど|から|し)(?=[、，,]|$)/u;

export const checkText = (text: string): Issue[] => {
  const issues: Issue[] = [];
  const tokens = tokenize(text);
  for (const token of tokens) {
    if (token.type === "fullwidth" && (token.text === "（" || token.text === "）")) {
      issues.push({ column: token.start, message: "全角かっこは使わない。半角かっこ () を使う。", rule: "fullwidth-paren" });
    }
    if (token.type === "space" && token.text.includes("　")) {
      issues.push({ column: token.start, message: "全角スペースは使わない。", rule: "fullwidth-space" });
    }
  }
  for (const gap of spacingGaps(text, tokens)) {
    issues.push({
      column: gap.start,
      message: gap.missing
        ? "半角文字と日本語の間には半角スペースを 1 つ入れる。"
        : "半角文字と日本語の間のスペースは半角 1 つにする。",
      rule: "space-between",
    });
  }
  const match = DESUMASU.exec(maskText(tokens));
  if (match) {
    issues.push({ column: match.index, message: "敬体は使わない。常体で書く。", rule: "desumasu" });
  }
  return issues;
};

export const normalizeText = (text: string): string => {
  const replaced = tokenize(text)
    .map((token) => {
      if (token.type === "fullwidth" && token.text === "（") {
        return "(";
      }
      if (token.type === "fullwidth" && token.text === "）") {
        return ")";
      }
      if (token.type === "space") {
        return token.text.replaceAll("　", " ");
      }
      return token.text;
    })
    .join("");
  let result = replaced;
  const gaps = spacingGaps(replaced, tokenize(replaced));
  for (const gap of gaps.toSorted((a, b) => b.start - a.start)) {
    result = `${result.slice(0, gap.start)} ${result.slice(gap.end)}`;
  }
  return result;
};

const PARENTHESIZED = /\([^()]*\)|（[^（）]*）|「[^「」]*」|『[^『』]*』/gu;
const SENTENCE_END_MARK = /[:：!！?？…]$/u;

const blankOut = (text: string, pattern: RegExp) => text.replace(pattern, (matched) => " ".repeat(matched.length));

// takesPeriod は、末尾がコードやリンクだけの文や、「:」「?」などで終わる文を、「。」を付ける対象から除くための区別である。
export type PeriodInfo = { endsWithPeriod: boolean; takesPeriod: boolean; sentences: number };

export const periodInfo = (text: string): PeriodInfo => {
  let masked = maskText(tokenize(text));
  // かっこの中の句点は、外側の文の終わりではない。
  for (let previous = ""; previous !== masked; ) {
    previous = masked;
    masked = blankOut(masked, PARENTHESIZED);
  }
  masked = masked.trim();
  const last = masked.lastIndexOf("。");
  const lastSentence = masked.slice(last + 1).trim();
  const endsWithPeriod = last !== -1 && lastSentence === "";
  const unfinished = !endsWithPeriod && JAPANESE.test(lastSentence) && !SENTENCE_END_MARK.test(lastSentence);
  const periodCount = masked.split("。").length - 1;
  return { endsWithPeriod, sentences: periodCount + (unfinished ? 1 : 0), takesPeriod: endsWithPeriod || unfinished };
};

export const missingFinalPeriod = (text: string): boolean => {
  const info = periodInfo(text);
  return !info.endsWithPeriod && info.takesPeriod && info.sentences >= 2;
};
