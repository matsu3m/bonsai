# Proofreading Guide

文書として残る全ての日本語テキスト (チャットでの会話は除く) は、書いた後に以下の手順で校正する。

- `yomiyasu` で校正する。特段指定のない場合は `--doc-type formal` を利用する。
- PR、Issue、コミットメッセージは、コミット時の検査の対象にならないため、`.md` ファイルに保存して `bonsai ja-style check --all` で表記を検査する。
