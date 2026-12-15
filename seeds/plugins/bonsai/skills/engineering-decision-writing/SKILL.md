---
name: engineering-decision-writing
description: 技術的な判断が決まった際に、方針と理由をまとめたドキュメントを作成・更新する。
---

最初に、`AGENTS.md` の日本語の文章の原則とコードコメントを確認する。

# Engineering Decision Writing

- [assets/decision.md](assets/decision.md) のテンプレートを遵守する。
- 作業対象リポジトリの `docs/engineering/decisions/<論点を表す英語の kebab-case>.md` に配置する。
- 判断を簡潔に書くドキュメントであるため、実装の詳細やプロダクトの仕様を書いてはいけない。
- 原則として 1 ドキュメントに入れて良い判断は 1 つまでとし、複数の論点を 1 つのドキュメントに詰め込まない。
- 変更の経緯を時系列で列挙するのではなく、現在の状態を宣言的に記述する。
- 編集時は、単に追記内容を既存の文章に付け足すのではなく、文書全体を再構成し、流れや情報の粒度が一貫した文書に仕上げる。
