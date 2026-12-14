---
name: engineering-decision-writing
description: 技術判断を記録する。
---

[日本語の校正](../../rules/japanese-style.md) と対象リポジトリの指示を確認する。

# Engineering Decision Writing

- [assets/decision.md](assets/decision.md) のテンプレートを遵守する。
- 配置先に指定がなければ、作業対象リポジトリの `docs/engineering/decisions/<論点を表す英語の kebab-case>.md` に配置する。
- 判断を簡潔に書くドキュメントであるため、実装の詳細やプロダクトの仕様を書いてはいけない。
- 技術的な判断ごとに文書を分ける。
- 現在の方針と判断の根拠を記述する。変更履歴は Git に残す。
- 編集時は文書全体を見直し、説明の順序と詳しさをそろえる。
