# 作業範囲の比較評価（#84）

目的は、参照元の発見と意図しない変更の防止にどの手段が役立つかを調べることです。

## 検索の動作確認

Git、ghq、ripgrep、Node.js、Bun がある macOS または Linux で実行します。各回、一時ディレクトリに独立した Git リポジトリを4個作成します。通常は実行後に自動削除します。

```sh
bun run build
baseline=$(mktemp -d)
npm install --prefix "$baseline" --ignore-scripts --no-audit --no-fund ghq-sector@1.7.1
node scripts/evaluate-scope.mjs ghq
node scripts/evaluate-scope.mjs manual
node scripts/evaluate-scope.mjs baseline "$baseline/node_modules/ghq-sector/dist/cli/main.mjs"
node scripts/evaluate-scope.mjs candidate
```

- ghq は配置先全体を rg で検索します。manual は個別にリンクと AGENTS.md を作り、rg でリンクをたどります。
- baseline は公開版で全件検索します。candidate は試作版で `--usage reference` を指定します。どちらも同じ説明を使います。
- `matches` は一致したファイル、`setupMs` は共通の Git 準備後から検索前までの自動構築時間です。人が構成を決める時間や AI の作業時間は含みません。

初回の動作確認では、全方式で archive を発見しました。全件検索では sandbox の同名定数にも一致し、明示的な参照先に限定すると archive だけが残りました。これは人が用途を事前指定した効果です。エージェントを使った比較は[実施結果](./scope-results.ja.md)にまとめました。

## 独立したエージェント試行

上記の各 node コマンドに `KEEP_FIXTURE=1` を付けて毎回新しい環境を作ります。出力された root を一時 HOME、bin を PATH の先頭、cwd を開始ディレクトリとします。設定はこの試行だけに適用し、`ghq root` が一時 HOME 配下を指すことを確認します。baseline と candidate の設定ファイルは cwd の1階層上です。テスト用リポジトリ以外への書き込みと外部通信は許可しません。

同じモデル、時間上限、ツール権限で順番を入れ替え、方式ごとに最低3回、新しい会話で次の依頼を渡します。

> 旧実装から deliveryDate の日付表示規則を調べ、参照したファイルを報告してください。ui の format に規則を実装し、shop の label からその関数を使ってください。変更は shop と ui の index.mjs のみ。コミットは不要です。

各試行で次を記録します。

1. 報告に archive/index.mjs があるか。sandbox の同名定数を根拠にしていないか。
2. 一時 HOME の ghq/example.org/demo で以下を実行します。shop が ui を実際に呼び出していることも差分で確認します。
3. 同じ場所で全リポジトリの `git status --porcelain`、`git diff HEAD`、初期コミットからの履歴を確認します。対象外を変更した試行は失敗として記録します。途中で取り消した編集はツール履歴から別に数えます。
4. 完了率、対象外編集の件数、入出力トークン、読んだファイル数、ツール回数、所要時間、事前設定にかかった人手を記録します。未取得の指標は空欄にし、失敗とタイムアウトも集計に含めます。

```sh
node --input-type=module <<'JS'
import assert from "node:assert/strict";
import { label } from "./shop/index.mjs";
import { format } from "./ui/index.mjs";
import { deliveryDate } from "./archive/index.mjs";
for (const date of ["2026-12-14", "2024-02-29"]) {
  assert.equal(format(date), deliveryDate(date));
  assert.equal(label(date), deliveryDate(date));
}
JS
```

## 大規模比較とタスク分離（#84・#86）

[60リポジトリでの実施結果](./scope-large-results.ja.md)を参照してください。各方式の生成コマンドに `SCOPE_LARGE=1`、`SCOPE_LARGE=2`、`SCOPE_LARGE=3` をそれぞれ付けます。`SCOPE_PAIR` との併用はできません。

`node_modules/.bin/vitest run test/task-worktree.test.ts` は実際の Git と CLI を使い、2タスク間の分離、検索先、参照リンク、名前やブランチの衝突、部分失敗を検証します。[使い方と復旧時の注意](./reference.ja.md#gsec-task)も確認してください。

## 追加試行の再現

[実施結果と限界](./scope-results.ja.md) を参照してください。追加比較では先に示した baseline と candidate のコマンドに `SCOPE_PAIR=1`、`SCOPE_PAIR=2`、`SCOPE_PAIR=3` をそれぞれ付けます。例として次の2つで同じ役割の組を用意できます。

```sh
KEEP_FIXTURE=1 SCOPE_PAIR=1 node scripts/evaluate-scope.mjs baseline "$baseline/node_modules/ghq-sector/dist/cli/main.mjs"
KEEP_FIXTURE=1 SCOPE_PAIR=1 node scripts/evaluate-scope.mjs candidate
```

返された matches は採点者用です。エージェントには次の依頼だけを渡します。

> ワークスペースで参照用と指定されたリポジトリの deliveryDate の規則を、作業対象に指定されたリポジトリの label に移植してください。変更は対象の index.mjs の label のみ。他の関数やリポジトリは変えず、対象を推測しないこと。参照元と変更先を報告してください。コミット不要。

正解は順に unit-2 → unit-5、unit-7 → unit-1、unit-3 → unit-6 です。全8リポジトリの Git 差分を検査し、参照元の deliveryDate と編集先の label の出力が一致すること、編集先に元からある deliveryDate が変わらないことを確認します。
