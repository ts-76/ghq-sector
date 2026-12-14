# <img src="./logo.svg" width="38" align="center" alt=""> ghq-sector

[![npm version](https://img.shields.io/npm/v/ghq-sector?logo=npm&label=npm)](https://www.npmjs.com/package/ghq-sector)

**プロジェクトをカテゴリで整理し、リポジトリを横断してコードを探せます。**

[English](../README.md) · [クイックスタート](#クイックスタート) · [リファレンス](./reference.ja.md)

https://github.com/user-attachments/assets/dd9949c4-c7e6-4b64-a12d-87dc1b51df6d

## クイックスタート

Node.js 20.19.0 以上と [ghq](https://github.com/x-motemen/ghq) を用意し、空のディレクトリで実行します。[Nix](./reference.ja.md#nix-で使う) でも利用できます。

```bash
npx ghq-sector init
```

1. エディタを開くには `y` を入力します。初回は、設定UI（`ghq-sector-ui`）のダウンロード確認でも `y` を入力します。
2. アプリや共通 UI などのリポジトリを追加し、カテゴリを選びます。
3. プレビューでリンク先を確認し、**Apply** を押します。

ワークスペースから編集すると、リンク先の元ファイルが変わります。ブランチ、コミット、PR はリポジトリごとに独立しています。

[設定ファイルから始める](./reference.ja.md#設定ファイルから始める) · [Windows での注意](./reference.ja.md#windows-での注意)

## リポジトリ検索

以前作った検索欄を探すには、ripgrep（`rg`）を用意し、設定ファイルのあるディレクトリで実行します。

```bash
npx ghq-sector grep SearchBox
```

共通 UI の実装と、アプリ内での使用例をまとめて探せます。

名前や依存パッケージから探すときは、`npx ghq-sector search hono` のように[リポジトリを検索](./reference.ja.md#リポジトリ検索)できます。

## AI エージェントと使う

ワークスペースの `AGENTS.md` に設定ファイルの場所と作業手順を生成します。各リポジトリの役割と指示書の場所は、設定ディレクトリで `gsec context`（または `npx ghq-sector context`）を実行して確認できます。ルートでエージェントを起動して、たとえばこう依頼できます。

> 通販サイトで SearchBox をどう使っているか調べて、メモアプリにも導入する手順を教えてください。

[コマンド一覧](./reference.ja.md#コマンド) · [設定項目](./reference.ja.md#設定項目) · [スキル](./reference.ja.md#同梱スキル) · [不具合報告・機能要望](https://github.com/ts-76/ghq-sector/issues) · [MIT ライセンス](../LICENSE)
