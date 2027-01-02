# Bonsai の開発規約

## 記載禁止事項

本リポジトリは一般公開されているため、以下の情報を記載しない。

- Bonsai を利用する組織およびプロジェクトの名称、URL、識別子、業務内容
- 非公開リポジトリに関する情報

この制限は生成物、ログ、コミットメッセージ、Issue、PR にも適用する。記述例には架空のデータを使用する。

## 開発環境の構築

初回のみ、リポジトリのルートで以下のコマンドを順に実行する。

```sh
mise install --locked
mise run setup
```

## 配布物の配置

配布物は `seeds/` に配置する。Claude Code と Codex は、リポジトリ直下の `.claude-plugin/marketplace.json` をマーケットプレイスの共通定義として使用する。

## 設定の同期

同期処理を変更する場合は、以下の要件を検証するテストを追加する。

- 同期対象外の設定が保持されること。
- 同一条件で同期処理を再実行した際に差分が生じないこと。

## 日本語の表記と校正

日本語は [表記の規則](seeds/plugins/bonsai/rules/japanese-style.md) と [文章の規則](seeds/plugins/bonsai/rules/japanese-writing.md) に従って記述する。コードコメントには [コードコメントの規則](seeds/plugins/bonsai/rules/code-comment-style.md) も適用する。

日本語の文章はすべて `yomiyasu` で校正する。Issue と PR のタイトルには `--doc-type pr` を指定する。その他の文章には、別途指定がある場合を除き `--doc-type formal` を指定する。

## コミット前の検証

1. `mise run check` で変更内容を検証する。
2. `git diff --cached` でファイル名と差分を検査し、[記載禁止事項](#記載禁止事項)に該当する情報が含まれていないことを確認する。
3. `lefthook run pre-commit` でステージ済みの変更を検査する。
