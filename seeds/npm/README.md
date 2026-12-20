# Bonsai

個人用の開発標準

## Storybook で画面をレビューする

Vite 8 を使う Storybook 10.6 以降の 10 系で、画面上の要素にコメントを付けられる。ローカルの AI エージェントは CLI からコメントを読み、同じスレッドに返信できる。

1. 対象アプリで `pnpm add -D @matsu3m/bonsai` を実行する。
2. `.storybook/main.ts` の `addons` 配列に `"@matsu3m/bonsai/storybook-review"` を追加する。
3. Storybook の開発サーバーを起動し、`localhost` で Story を開く。Docs と静的ビルドにはレビュー用の UI を表示しない。
4. **コメントを追加** を押し、対象の要素を選んでコメントを送信する。投稿したコメントと返信はピンまたは **コメント一覧** から確認できる。

### CLI でコメントに返信する

対象アプリで次のコマンドを実行する。`list` は全スレッドを JSON 配列で返す。`wait` は、状態が `open` で最後の発言者が利用者のスレッドを待ち、該当する全件を JSON 配列で返して終了する。

```sh
pnpm exec bonsai storybook-review list
pnpm exec bonsai storybook-review wait
```

各スレッドには ID (`id`)、Story の ID (`storyId`)、対象要素 (`target`)、発言履歴 (`messages`)、対応状況 (`status`) が含まれる。Storybook から取得できる場合はファイル名 (`file`) も記録する。

`id` に対象スレッドの ID を指定し、作業の開始と完了を記録する。

```sh
pnpm exec bonsai storybook-review respond "$id" in_progress
pnpm exec bonsai storybook-review respond "$id" resolved "見出しを中央に配置した。"
```

質問を返す場合は `respond "$id" open "どの見出しを変更するか。"` を使う。利用者が返信すると、対応済みのスレッドも `open` に戻り、再び `wait` の対象になる。

### コメントの保存先

Bonsai は Node.js 24 以降の組み込み SQLite を使い、`~/.bonsai/storybook-review/` 以下に設定ディレクトリの実パスごとに履歴を保存する。CLI は Storybook の停止中も使える。Storybook と CLI は同じホームディレクトリを使う必要がある。

既定の設定ディレクトリは `.storybook` である。別の場所を使う場合は各コマンドに `--config-dir apps/example/.storybook` のように指定する。
