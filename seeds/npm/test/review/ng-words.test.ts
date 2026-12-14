import { expect, test } from "vitest";
import { renderNgWords } from "../../../plugins/bonsai/hooks/ng-words.ts";

test("辞書を、避けるワードと推奨するワードの表にする", () => {
  expect(renderNgWords([{ replacement: "限定する", word: "限る" }])).toBe(
    ["| 避けるワード | 推奨するワード |", "| --- | --- |", "| 限る | 限定する |"].join("\n"),
  );
});

test("辞書の書式が不正なら、エラーにする", () => {
  expect(() => renderNgWords({})).toThrow("配列");
  expect(() => renderNgWords([{ word: "限る" }])).toThrow("1 件目");
  expect(() => renderNgWords([{ replacement: "限定する", word: "" }])).toThrow("1 件目");
});
