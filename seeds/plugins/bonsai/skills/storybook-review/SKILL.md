---
name: storybook-review
description: Storybook を起動し、Agentation 経由で収集したコメントに基づいて画面を修正する。
---

1. 対象アプリ (既定は `apps/web`) で `pnpm storybook` をバックグラウンドで起動する。
2. リポジトリのルートで `node packages/typescript/storybook-review/scripts/wait-for-comments.ts <対象アプリのパス>` をバックグラウンドで実行し、Storybook の URL をユーザーに提示する。
3. 指摘を反映して動作を確認した後、受信したファイルを削除し、手順 2 に戻る。終了の指示を受けたら両方のプロセスを停止する。
