---
name: github-pr-creation
description: GitHub pull request (PR) の作成と更新
---

# GitHub PR Creation

## 基本事項

- タイトルと本文は日本語で記述する。
- タイトルと本文は `yomiyasu` skill の `--doc-type pr` と `--doc-type formal` で校正する。
- Lefthook で `bonsai proofread` を使う場合は、投稿前にタイトルと本文を `pnpm exec bonsai proofread --stdin` に渡す。校正用の CLI は Lefthook と同じものを指定する。指摘を修正して再検査し、判定できなければ投稿を止める。
- 本文は作業対象リポジトリの PR テンプレート (`.github/pull_request_template.md` など) に従う。指定がなければ、他のスキルの書式よりも [共通テンプレート](assets/pull_request_template.md) を優先する。
- 一部だけを更新する場合も、タイトルと本文全体を確認し、見出しとその順序をテンプレートに合わせる。
- 作成・更新後に GitHub 上のタイトルと本文を取得し、反映を確認する。

## 本文のスタイル

- 簡潔さを重視し、変更差分を読めばわかることは書かない。
- セクションに記載する内容がない場合はセクションごと省略し、中身の無い文章を書かないようにする。
