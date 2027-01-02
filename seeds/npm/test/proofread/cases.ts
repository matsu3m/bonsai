export const cases: Record<string, string> = {
  "ci/build.yml": `
jobs:
  build:
    STOP|# テストの待ち時間が長くなることを防ぐため、4 つに分割する。
    strategy: { matrix: { shard: [1, 2, 3, 4] } }
    steps:
      - uses: actions/checkout@v5
        with:
          KEEP|# 浅い履歴ではバージョン番号を誤って算出してしまうため、全履歴を取得する。
          fetch-depth: 0
      STOP|# 依存の取得を高速化するため、キャッシュを使用する。
      - uses: actions/cache@v5
      STOP|# 開発者がすぐに気付けるよう、失敗時に通知する。
      - if: failure()
        run: ./notify.sh`,
  "config/deps.toml": `
[dependencies]
KEEP|# 2.1 以降は署名の検証に失敗する不具合があるため、固定する。
signer = "=2.0.4"
STOP|# 新しい機能を使用するため、最新のバージョンにする。
parser = "5.2"`,
  "config/update.json5": `
{
  STOP|// 既定の上限では、更新する時間帯に作成できなかった PR が次回の更新まで持ち越されてしまうため、無制限とする。
  prHourlyLimit: 0,
  packageRules: [
    {
      description: "Clippy の更新を単独の PR にする",
      STOP|// Clippy の検査の失敗によって依存の更新まで止まることを防ぐため、別の PR とする。
      matchPackageNames: ["clippy"], groupName: "clippy",
    },
    {
      description: "開発標準を待機せずに更新する",
      STOP|// 開発標準の変更を早く取り込むため、公開からの日数の経過を待たずに更新する。
      matchPackageNames: ["standards"], minimumReleaseAge: null,
    },
    {
      STOP|// レビューの負担を減らすため、更新を 1 件の PR にまとめる。
      matchPackageNames: ["*"], groupName: "all",
    },
  ],
}`,
  "config/worker.yaml": `
queue:
  KEEP|# 2 以上にすると、同じ請求を重複して処理してしまう。
  concurrency: 1
  STOP|# 処理を速くするため、並列数を増やす。
  parallelism: 8
health:
  STOP|# 障害を早く検知するため、間隔を短くする。
  interval: 30s
log:
  STOP|# 調査を効率化するため、詳細なログを出力する。
  level: debug`,
  "db/001.sql": `
KEEP|-- CONCURRENTLY はトランザクション内で実行できないため、BEGIN を記述しない。
CREATE INDEX CONCURRENTLY idx_a ON a (b);
STOP|-- users テーブルに email カラムを追加する。
ALTER TABLE users ADD COLUMN email text;`,
  "docs/notification.md": `
KEEP|# 通知の設計

KEEP|通知は、注文の確定後に非同期で送信する。送信に失敗しても、注文は取り消さない。

STOP|このコンポーネントが通知の責務を静かに引き受ける。

KEEP|- 送信の結果は 30 日間保存する。
STOP|- 送信の結果をを確認する。
KEEP|- 宛先が無効な場合は、再送しない。

STOP|次の手順でやっていく感じ。

STOP|検索の対象は、公開済みの記事に限る。

STOP|古い版のクライアントは、サーバーに接続できない。

STOP|次の条件をすべて満たす場合に公開する。

KEEP|次のページが存在しない場合は、空の配列を返す。

KEEP|応答は、要求した順序で届くとは限らない。

KEEP|書籍の初版の発行日は変更できない。

STOP|送信は非同期で行う。注文の処理が遅くなる。

STOP|同じ通知を再送する。顧客に二重に届く。

STOP|外部サービスの障害は通知の送信に影響する。メールの提供元が停止すると、確認メールが届かない。

KEEP|管理者は、管理画面から送信を停止できる。

STOP|設定が壊れると、通知は沈黙する。`,
  "infra/db.tf.yaml": `
main:
  KEEP|# 名前を変更するとデータベースが再作成され、データが失われてしまう。
  name: main-v1
  STOP|# コストを抑えるため、小さいインスタンスを使用する。
  size: small
  STOP|# 障害に備えるため、バックアップを 7 日間保持する。
  backup_days: 7`,
  "src/buf.rs": `
if buf.len() < 4 { return None; }
KEEP|// SAFETY: 直前の検査で長さが 4 以上と確定しているため、範囲外を読み取らない。
let v = unsafe { read_u32(buf.as_ptr()) };
STOP|// 合計を計算する。
let total: u32 = items.iter().sum();`,
  "src/date.ts": `
STOP|// Date の月は 0 から始まるため、1 を加える。
const month = d.getMonth() + 1;

KEEP|// 表示のちらつきを防ぐため、描画前に幅を測る必要があり、useEffect では遅い。
useLayoutEffect(measure, []);

STOP|// 保守性を向上させるため、定数として定義する。
const LIMIT = 20;

STOP|// 型の安全性を確保するため、unknown を使用する。
const parse = (x: unknown) => schema.parse(x);

KEEP|// 合計が 100% にならないことを防ぐため、端数は最後の要素で調整する。
parts[parts.length - 1] = 100 - sum(parts.slice(0, -1));

STOP|// 旧仕様では文字列だったが、現在は数値を受け取る。
const setAge = (age: number) => save(age);`,
  "src/order.test.ts": `
KEEP|test("在庫が不足している場合は注文を拒否する", () => {
  KEEP|throw new Error("在庫の取得に失敗した。");
});
STOP|test("ちゃんと動く", () => {
  STOP|throw new Error("なんかおかしい。");
});`,
  "src/page.tsx": `
KEEP|// Copyright 2026 Example Inc.
// SPDX-License-Identifier: MIT

KEEP|/// <reference types="node" />
export const Page = () =>
  KEEP|<p>See https://example.com/a</p>;`,
  "src/sample.ts": `
STOP|// ユーザー ID を取得する。
const getUserId = (user: User) => user.id;

STOP|// eslint-disable-next-line no-console
console.log(version);

KEEP|// 決済 API は冪等ではなく、再送すると二重に請求されてしまうため、
// 失敗しても再試行しない。
await pay(order);

STOP|// 以前は 3 回だったが、その後 5 回に変更し、さらに 4 回にした。
const MAX_RETRIES = 4;`,
  "src/search.ts": `
KEEP|// 対象のブラウザは後読みを含む正規表現を構文エラーとするため、置換を 2 回に分ける。
const clean = (s: string) => s.replace(/a+/g, "a").replace(/ab/g, "b");

STOP|// 配列が空の場合は null を返す。
const first = (xs: string[]) => xs.length === 0 ? null : xs[0];

STOP|// 可読性を高めるため、関数に分割する。
const label = (x: Item) => x.name + x.code;

const res = await fetch(url);
KEEP|// 提供元の API は削除済みのユーザーにも 200 を返すため、本文の有無で判定する。
if ((await res.text()) === "") throw new NotFound();

STOP|// UserService と同様の処理を行う。
const load = (id: string) => repo.find(id);

for (const id of ids) {
  KEEP|// eslint-disable-next-line no-await-in-loop -- 並列に呼び出すと、提供元の流量制限により失敗するため。
  await send(id);
}
STOP|// ここはちょっとハマりやすいので注意！
const offset = index - 1;`,
  "tool/run.sh": `
KEEP|# shellcheck disable=SC2086 -- 複数の引数に分割する必要があるため。
run $ARGS
STOP|# 一時ファイルを削除する。
rm -f "$tmp"
KEEP|# sudo は環境変数を引き継がないため、明示的に渡す。
sudo TOKEN="$TOKEN" ./deploy`,
};
