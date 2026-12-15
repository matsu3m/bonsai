---
name: pre-review
description: GitHub pull request (PR) を作成する前のレビュー
---
# Pre Review

## 観点

以下は目安であり、レビュワーの判断で観点を追加・省略してよい。

- Issue の完了条件 (issue が無い作業の場合はユーザーに指示された完了条件) を確認できるテストが揃っているか。
- 不具合や脆弱性の問題がないか。
- ベストプラクティスに沿っているか。根拠には公式ドキュメントや広く認められた指針・原則を用いる。
- 決定事項の docs (`docs/engineering/decisions`) のルールを遵守しているか。その他の既存 docs (`docs/*-proposed`) は、提案段階の仮のものであるため、参考程度に留める。
- リポジトリの既存のコードベースのパターンと一貫しているか。
- [check-list.md](check-list.md) の項目を満たしているか。

## 矛盾する指摘の対応

既存のコードベースとの一貫性とベストプラクティスが矛盾する場合は、まず、`docs/engineering/decisions` に意図的にベストプラクティスに反する旨のドキュメントが無いか確認する。ドキュメントがあれば、それに従う。無ければ、レビュー結果としては暫定的に既存のコードとの一貫性を優先し、ベストプラクティスに合わせる改善の issue を [github-issue-creation](../github-issue-creation/SKILL.md) で起票する。
