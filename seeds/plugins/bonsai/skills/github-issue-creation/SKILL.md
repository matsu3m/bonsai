---
name: github-issue-creation
description: GitHub issue の作成
---

# GitHub Issue Creation

## 基本事項

- タイトルと本文は日本語で記述する。
- タイトルと本文は `yomiyasu` skill の `--doc-type pr` と `--doc-type formal` で校正する。
- 本文は `.md` ファイルに保存し、`bonsai ja-style check --all` で表記を検査する。
- 本文は以下のテンプレートに従う。

```markdown
## 背景・目的

## 完了条件

## スコープ外

## 参考・関連
```

## 本文のスタイル

- 簡潔さを重視して書く。
- **完了条件** はテストとして実行できる形で書く。E2E テストの 1 テストケースが 1 完了条件に対応する粒度を目安とする。
- **スコープ外** は他の issue とのスコープの境界を明示したい場合にのみ記載する。
- 親子関係や依存関係は sub-issue や blocked by で表現する。本文のリンクだけで表現しない。
- セクションに記載する内容がない場合はセクションごと省略し、中身の無い文章を書かないようにする。
