import { readFileSync } from "node:fs";

const stringField = (value: unknown, key: string): string | undefined => {
  const found: unknown = typeof value === "object" && value !== null ? Reflect.get(value, key) : undefined;
  return typeof found === "string" && found !== "" ? found : undefined;
};

export const renderNgWords = (raw: unknown): string => {
  if (!Array.isArray(raw)) {
    throw new TypeError("避けるワードの辞書は配列で書く。");
  }
  const rows = raw.map((entry: unknown, index) => {
    const word = stringField(entry, "word");
    const replacement = stringField(entry, "replacement");
    if (word === undefined || replacement === undefined) {
      throw new TypeError(`避けるワードの辞書の ${index + 1} 件目に、word と replacement を空でない文字列で書く。`);
    }
    return `| ${word} | ${replacement} |`;
  });
  return ["| 避けるワード | 推奨するワード |", "| --- | --- |", ...rows].join("\n");
};

const NG_WORDS_FILE = new URL("ng-words.json", import.meta.url);

export const loadNgWords = (): string => renderNgWords(JSON.parse(readFileSync(NG_WORDS_FILE, "utf8")));
