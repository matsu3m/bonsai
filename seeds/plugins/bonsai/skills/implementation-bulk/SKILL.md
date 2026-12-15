---
name: implementation-bulk
description: Issue の実装から pull request (PR) 作成までの手順。準備作業を先行する PR に切り出し、本体の変更を 1 つの PR にまとめる。
---

# Implementation (Bulk)

## 引数

第 1 引数で実装担当の CLI (`claude` または `codex`) を指定する。省略時は `codex` を使用する。残りの引数は作業指示として扱う。

## 役割

- 実行者は高品質モデルでトークン消費が大きいため、トークンを大きく消費する作業 (コーディングなど) は CLI で起動した実装担当に依頼する。
- 実行者は、実装担当の進捗管理、作業調整、レビューといったオーケストレーションに注力し、merge ready な品質の PR を作り上げることに責任を持つ。

## 実装担当

引数で選択した CLI を以下のコマンドで起動する。並行して進められる作業がある場合は、複数の実装担当を同時に起動しても良い。また、worktree を作成して作業空間を分割しても良い。

| 実装担当   | 起動方法                                                       |
| ------ | ---------------------------------------------------------- |
| Claude | `claude -p --model opus --effort medium` |
| Codex  | `codex exec -m gpt-6.2-astra -c model_reasoning_effort=low` |

## 手順

1. Design Doc (指定がある場合)、Issue、関連ドキュメント (`docs/engineering`) の内容を確認する。
2. 作業を準備作業と本体の変更に分け、実装担当に依頼して進捗管理と作業調整を行う。準備作業とは、ファイルのリネームや移動のような、本体の変更に先立って行うリファクタ作業を指す。準備作業は内容ごとに別の PR とし、本体の変更より先に作成する。本体の変更は行数にかかわらず 1 つの PR にまとめる。
3. PR 作成の準備が整ったら [pre-review](../pre-review/SKILL.md) を実行し、指摘の修正を実装担当に依頼する。merge ready な品質になるまでレビューと修正依頼を繰り返す。
4. [github-pr-creation](../github-pr-creation/SKILL.md) で PR を作成する。準備作業の PR がある場合は、[stacked pull requests](https://docs.github.com/en/pull-requests/how-tos/stacked-pull-requests) (`gh stack`) で準備作業の PR の上に本体の PR をスタックする。
