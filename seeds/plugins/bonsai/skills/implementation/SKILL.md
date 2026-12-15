---
name: implementation
description: Issue の実装から pull request (PR) 作成までの手順
---

最初に [共通事項](../../references/usage.md)、[日本語の文体](../../rules/japanese-style.md)、[コードコメント](../../rules/code-comment-style.md) を確認する。
# Implementation

## 手順

1. Issue および関連ドキュメント (`docs/engineering`) の内容を確認する。
2. 実装する。
3. [pre-review](../pre-review/SKILL.md) の実行と修正を、スコア 3 以上の指摘が解消されるまで反復する (上限 2 周)。上限に到達した場合は再度 [pre-review](../pre-review/SKILL.md) を実行し、スコア 3 以上の指摘が残存する場合は、PR 作成時に要判断事項として明記する。**ベストプラクティス** の観点については、1 周目のみで良い。
4. [github-pr-creation](../github-pr-creation/SKILL.md) で PR を作る。
