import baseConfig from "./base.ts";
import { defineConfig } from "oxlint";

export default defineConfig({
  extends: [baseConfig],
  plugins: ["react", "jsx-a11y"],
  rules: {
    // 有効化したグループのうち off にするルール。

    // 正当な ARIA の使い方にまで HTML タグへの置き換えを求め、操作や通知の意味を変えてしまう場合があるため。
    "jsx-a11y/prefer-tag-over-role": "off",

    // JSX の入れ子を浅くするためだけのコンポーネント分割を避けるため。
    "react/jsx-max-depth": "off",
    // props をそのまま渡すラッパーでは、個別の列挙による渡し忘れを避けるため。
    "react/jsx-props-no-spreading": "off",
    // automatic JSX runtime では、JSX のためだけの React の import は不要なため。
    "react/react-in-jsx-scope": "off",

    // 有効化したグループのルールのオプション設定

    "jsx-a11y/no-autofocus": ["error", { ignoreNonDOM: true }],

    "react/function-component-definition": [
      "error",
      { namedComponents: "arrow-function", unnamedComponents: "arrow-function" },
    ],
    "react/state-in-constructor": ["error", "never"],

    // pedantic (有効化していないグループ) のうち on にするルール

    "react/no-unescaped-entities": "error",

    // restriction (有効化していないグループ) のうち on にするルール

    "react/button-has-type": "error",
    "react/jsx-filename-extension": ["error", { extensions: [".tsx"] }],
    "react/no-clone-element": "error",
    "react/no-danger": "error",
    "react/no-react-children": "error",
    "react/no-unknown-property": "error",
    "react/only-export-components": ["error", { allowConstantExport: true }],
    "react/prefer-function-component": ["error", { allowErrorBoundary: true }],
    "react/rule-suppression": "error",
    "react/syntax": "error",
    "react/todo": "error",
    "react/unsupported-syntax": "error",
  },
});
