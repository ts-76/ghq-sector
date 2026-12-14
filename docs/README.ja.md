# <img src="./logo.svg" width="38" align="center" alt=""> ghq-sector

[![npm version](https://img.shields.io/npm/v/ghq-sector?logo=npm&label=npm)](https://www.npmjs.com/package/ghq-sector)

**複数のリポジトリから、AIと作業するための仮想モノレポをタスクごとに作れます。**

[English](../README.md) · [クイックスタート](#クイックスタート) · [リファレンス](./reference.ja.md)

https://github.com/user-attachments/assets/dd9949c4-c7e6-4b64-a12d-87dc1b51df6d

## クイックスタート

たとえば、注文履歴の表示を変えるときは、Web と API を編集し、仕様書を参照します。ghq-sector は編集先ごとに Git worktree を作り、仕様書へのリンクと一緒にひとつのフォルダにまとめます。履歴、テスト、PR はリポジトリごとに管理できます。

Node.js 20.19.0 以上、Git、[ghq](https://github.com/x-motemen/ghq) を用意してください。以下は `npx ghq-sector --help` に `discover` がある版向けです。1.8.0 では[設定ファイルから始める](./reference.ja.md#設定ファイルから始める)か、設定画面を使えます。

### 1. AI と設定を作る

空の設定ディレクトリで初回だけ実行します。既存の設定があれば、そのディレクトリで次の依頼から始めます。

```bash
npx ghq-sector init --yes --workspace-root "$PWD/workspace"
```

次の依頼をエージェントに渡します。名前は手元のリポジトリに合わせてください。

> 注文履歴の表示を変えたい。web と api が編集先で、注文仕様の正本は contracts です。`npx ghq-sector discover --json` で候補を調べ、既存の設定を残して `ghq-sector.config.json` の差分を提案してください。編集先は `usage` を `work`、contracts は `reference` にして、`sourceOfTruthFor` に「注文仕様」と記録してください。候補が曖昧なら確認してください。

設定案を確認して保存したら、次のように依頼できます。

> `npx ghq-sector context --json` と `npx ghq-sector doctor --freshness --json` で、対象、役割、クローンの状態を確認してください。フックとコピー先を確認し、問題がなければ `npx ghq-sector sync` で反映してください。

### 2. 今回の作業場所を作る

```bash
npx ghq-sector task create orders --work web,api --reference contracts
```

表示されたタスクのディレクトリでエージェントを起動します。編集先には元の HEAD から作った別ブランチがあり、未コミットの変更は引き継ぎません。**参照先は書き込み可能な共有リンク**です。通常のワークスペースのリンクも元のクローンにつながります。

> `npx ghq-sector context` と各リポジトリの指示を読んで、注文日時を注文履歴に表示してください。contracts は参照だけにしてください。最後に各編集先のテストと `npx ghq-sector task check` を実行し、変更点をまとめてください。

`task check` は編集漏れや参照先の変更を検出します。実装が正しいかは各リポジトリのテストとレビューで確認します。

## 設定の更新と検索

- **リポジトリを追加する** — 設定ディレクトリで `npx ghq-sector discover --json` を再実行すると、未登録の候補を確認できます。
- **更新前に確認する** — `npx ghq-sector update --dry-run` は手元の Git 情報を使います。リモートの状態も確認する場合は `--fetch` を追加します。
- **コードを探す** — ripgrep があれば `npx ghq-sector grep SearchBox` で文字列の出現箇所を、`npx ghq-sector search hono` で依存関係などからリポジトリを探せます。
- **設定画面を使う** — 初回は `npx ghq-sector init`、設定済みなら `npx ghq-sector edit` を実行します。初回は任意の UI パッケージのダウンロード確認があります。

[Nix で使う](./reference.ja.md#nix-で使う) · [Windows での注意](./reference.ja.md#windows-での注意)

[コマンド一覧](./reference.ja.md#コマンド) · [設定項目](./reference.ja.md#設定項目) · [スキル](./reference.ja.md#同梱スキル) · [不具合報告・機能要望](https://github.com/ts-76/ghq-sector/issues) · [MIT ライセンス](../LICENSE)
