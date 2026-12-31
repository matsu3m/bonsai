# Bonsai

個人用の開発標準

## コミット前の日本語校正

`@matsu3m/bonsai` と Lefthook を導入し、`lefthook.yml` に以下の設定を追加する。初回は `pnpm exec lefthook install` を実行する。

```yaml
extends:
  - node_modules/@matsu3m/bonsai/configs/lefthook/base.yml
```

`base.yml` はコミット前に `bonsai proofread --staged` を実行する。ステージした変更の表記を検査し、問題がなければ校正対象の日本語を Claude Code (Fable) に送る。対象はコメント、Markdown 本文、テスト名、JavaScript と TypeScript のエラー文などである。送信にはログインと通信が必要になる。

従来の `ja-style.yml` は廃止した。AI 校正を使う場合は参照先を `base.yml` に変更する。表記だけを検査する場合は `ja-style.yml` の参照を削除し、`pre-commit` で `pnpm exec ja-style check --staged` を実行する。

Codex を使う場合は上の設定の代わりに以下を指定する。

```yaml
pre-commit:
  jobs:
    - name: proofread
      run: pnpm exec bonsai proofread --staged --reviewer codex
```

校正はファイルを書き換えない。誤字などの指摘があれば、該当箇所を修正して再ステージする。表現の好みによる提案はコミットを妨げない。認証や通信の失敗、判定漏れがあるとコミットを中止する。

PR のタイトルと本文は `pnpm exec bonsai proofread --stdin` に標準入力で渡す。終了コードは合格が `0`、要修正が `1`、判定不能が `2` となる。

プラグインの更新後はコミット時の手動承認がなくなる。プラグインだけを使っていた場合は、校正を続けるために上記の Lefthook 設定を追加する。
