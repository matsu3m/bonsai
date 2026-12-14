---
name: github-issue-creation
description: GitHub に Issue を作成する。
---

# GitHub Issue Creation

## 基本事項

- タイトルと本文は日本語で記述する。
- `yomiyasu` で校正する。タイトルには `--doc-type pr`、本文には `--doc-type formal` を使う。
- 本文は以下のテンプレートに従う。

```markdown
## 背景・目的

## 完了条件

## スコープ外

## 参考・関連
```

## 本文のスタイル

- 簡潔さを重視して書く。
- **完了条件** はそれぞれをテストで確認できる形で書く。
- **スコープ外** は他の Issue との分担を明記する場合に使う。
- 親子関係や依存関係は sub-issue や blocked by で表現する。本文のリンクだけで表現しない。
- 記載する内容がない節は省略する。
