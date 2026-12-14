# <img src="./logo.svg" width="38" align="center" alt=""> ghq-sector

[![npm version](https://img.shields.io/npm/v/ghq-sector?logo=npm&label=npm)](https://www.npmjs.com/package/ghq-sector)

**プロジェクトをカテゴリで整理し、リポジトリを横断してコードを探せます。**

「あの検索欄、どこで作ったっけ？」そんなときは、アプリや共通 UI、実験用のリポジトリをまとめて[検索](#リポジトリ検索)。`gsec grep SearchBox` で、コンポーネントの実装と、それを使っている画面の両方を探せます。

[English](../README.md) | 日本語 · [クイックスタート](#クイックスタート)

https://github.com/user-attachments/assets/dd9949c4-c7e6-4b64-a12d-87dc1b51df6d

AI エージェントにも、作業に必要なリポジトリをまとめて渡せます。たとえば注文 API、Web アプリ、仕様書をひとつの作業場所にリンクし、それぞれの役割と指示書の場所をルートの `AGENTS.md` に自動でまとめます。

```text
~/workspace/orders/
├── AGENTS.md
├── apps/
│   └── web       → ~/ghq/github.com/acme/web
├── services/
│   └── orders    → ~/ghq/github.com/acme/orders
└── docs/
    └── handbook  → ~/ghq/github.com/acme/handbook
```

各ディレクトリは `ghq` で管理しているクローンへのシンボリックリンクです。編集は元のクローンに反映され、ブランチ、コミット、PR はリポジトリごとに独立しています。別のマシンでは、共有した JSON / YAML 設定から同じ構成を再現できます。

## 必要環境

- Node.js 20.19.0 以上
- `ghq`
- `gh`（editor の GitHub repository suggestion や shorthand owner 解決で使用）

### Nix で使う

Apple Silicon 搭載の Mac と Linux（x86_64、ARM64）に対応しています。Nix の `nix-command` と `flakes` を有効にし、用途に応じて次のいずれかを実行してください。

```sh
nix run github:ts-76/ghq-sector -- --help
nix shell github:ts-76/ghq-sector
nix profile add github:ts-76/ghq-sector
```

上から順に、ヘルプの表示、一時的なシェルの起動、プロファイルへのインストールです。シェル内やインストール後は `gsec` と `ghq-sector` のどちらでも実行できます。

Flake は npm 公開版のバージョンを固定し、tar、gzip、Node.js、ghq、Git、ripgrep、GitHub CLI をまとめて提供します。GitHub アカウントを使う機能には `gh auth login` が必要です。別の Flake からは `packages.${system}.default` を参照できます。

## Windows での注意

`ghq-sector` は workspace 内に symlink を作成します。Windows では symlink 作成に次のいずれかが必要な場合があります。

- 管理者権限で起動した shell
- Windows の開発者モードの有効化

`gsec sync` や `gsec apply` 実行時に `EPERM: operation not permitted, symlink ...` が出る場合は、管理者権限の shell で再実行するか、先に開発者モードを有効にしてください。

## クイックスタート

空のディレクトリに次の内容を `ghq-sector.config.json` として保存します。`acme` と各リポジトリ名は実際のものに置き換え、`description` にはどの変更を担当するかを書きます。

```json
{
  "ghqRoot": "~/ghq",
  "workspaceRoot": "~/workspace/orders",
  "categories": ["apps", "services", "docs"],
  "repos": [
    { "provider": "github.com", "owner": "acme", "name": "web", "category": "apps", "description": "Order history UI and API client" },
    { "provider": "github.com", "owner": "acme", "name": "orders", "category": "services", "description": "Order API and response schema" },
    { "provider": "github.com", "owner": "acme", "name": "handbook", "category": "docs", "description": "Public API examples" }
  ]
}
```

```bash
npx ghq-sector apply
npx ghq-sector doctor
cd ~/workspace/orders
```

`apply` は不足しているリポジトリをクローンし、リンクと `AGENTS.md` を生成します。`doctor` でリンク先を確認したら、このディレクトリでエージェントを起動し、たとえば次のように依頼します。

> ルートの AGENTS.md と各リポジトリの作業指示を読んでください。注文 API のレスポンスに deliveryDate を追加する場合、画面と公開ドキュメントのどこに影響しますか？ まだ編集せず、該当ファイルと必要なテストをリポジトリごとに挙げてください。

エージェントがリンク先を読めない場合は、対象のクローンがアクセス許可の範囲に入っているか確認してください。同じクローンを複数のワークスペースから編集すると、未コミットの変更も共有されます。

### エージェントに渡す情報を調整する

- `sync`、`apply`、`clone` はルートの `AGENTS.md` を更新します。チームのルールは `<!-- ghq-sector:start -->` と `<!-- ghq-sector:end -->` で囲まれた範囲の外に書くと、再同期後も残ります。
- 説明には `repos[].description`（最大120文字）を優先し、省略時は `package.json` の説明、README の順で最大30文字を抜粋します。各リポジトリ直下の `AGENTS.md` と `CLAUDE.md` はファイル名だけを掲載します。
- 設定を変更したら、元の設定ファイルがあるディレクトリで `npx ghq-sector sync` を実行します。新たにクローンが必要な場合は `apply` を使います。共有された設定は実行前にフックやコピー先を確認してください。

### 画面から設定する

空のディレクトリで `npx ghq-sector init` を実行し、エディタを開くと、リポジトリの追加、プレビュー、適用ができます。初回は設定UIのダウンロードを確認されます。再度開くには `npx ghq-sector edit` を使います。

![設定エディタの操作例](../ghq-sector.gif)

以降の例では `npm install -g ghq-sector` で使える短縮コマンド `gsec` を使います。インストールしない場合は `npx ghq-sector` または `bunx ghq-sector` に読み替えてください。

## 作成されるもの

- `workspaceRoot/.ghq-sector/index.json` （再生成できるローカル検索用台帳）
- `workspaceRoot/AGENTS.md`（リポジトリ一覧と作業指示の場所）
- `ghq-sector.config.json`
- `workspaceRoot` 配下の category directory
- `ghq` 管理下の repository を指す symlink
- `workspaceRoot/.agents/skills/...` と `workspaceRoot/.claude/skills/...` 配下の optional な agent skill symlink
- `resources` に定義した copy 対象
- 有効な場合は VS Code 用 `.code-workspace`
- agent skill sync を有効にした場合の `.ghq-sector/agent-skills-report.json` と `.md` レポート

デフォルト category:

- `projects`
- `tools`
- `docs`

## 同梱 skill

この repository には、AI agent や自動化フロー向けに `skills/` 配下の再利用可能な skill も含まれています。

| Skill | 目的 | 使う場面 |
|---|---|---|
| `ghq-sector-cli` | 通常の `gsec` / `ghq-sector` コマンドフローを案内する skill | CLI 経由で workspace の初期化、編集、clone、sync、doctor、apply を行いたいとき |
| `ghq-sector-manual-workspace` | CLI を使わずに同等の categorized workspace を手動構築する手順をまとめた skill | `ghq-sector` をインストールできない環境で、mkdir / symlink / 手書き JSON による構築手順が必要なとき |

### skill の追加方法

この repository から skill を追加するには、次を実行します。

```bash
npx skills add https://github.com/ts-76/ghq-sector.git
```

追加される skill:

- `ghq-sector-cli`
- `ghq-sector-manual-workspace`

CLI を実行できる場合は `ghq-sector-cli` を、`ghq-sector` をインストール・実行できず plain shell operation で workspace を再現したい場合は `ghq-sector-manual-workspace` を使ってください。

## リポジトリ検索

「以前 Hono を使った実験を探し、参考になる実装だけ読む」ときは、設定ファイルがある場所で次のように実行します。各リポジトリは独立して扱います。同じカテゴリや技術を使っていても、相互依存や編集の可否は推測しません。

```bash
gsec index
gsec list --category experiments --dependency hono
gsec search cloudflare --language typescript --json
gsec context experiments/demo --json
gsec grep 'new Hono(' --category experiments --dependency hono
```

### 検索条件と結果

- `list` は設定順に表示します。`search` は名前、タグ、依存パッケージ、技術、説明、言語、パス、README の短い抜粋などを大文字小文字を区別せず部分一致で検索します。一致した項目を表示し、名前の完全一致などを優先します。
- `list`、`search`、`grep` は `--category`、`--tag`、`--language`、`--dependency`（開発用も含む）、`--technology`、`--has` を組み合わせて、すべてに一致するものを絞り込めます。`--has` には `agents-md`、`claude-md`、`readme`、`skills`、`ci`、または台帳にあるファイルの相対パスを指定します。任意のタグは設定の各リポジトリに `"tags": ["oss", "cli"]` のように追加します。
- `context <repository>` は台帳の詳細を返します。カテゴリ付きパス、`provider/owner/name`、一意な名前を使えます。技術の判定根拠、スクリプト名、指示ファイル、Git の最終コミット、登録時のリンク状態も確認できます。
- `grep` は別途インストールした ripgrep（`rg`）で、設定から解決したクローン内の現在のファイルを文字列検索します。リンク先はたどらず、隠しファイルや `node_modules`、`dist`、`vendor` などを除外します。出力には実際の行が含まれるので、共有前に確認してください。
- 各コマンドで `--config <ファイルまたはディレクトリ>` と `--json` が使えます。`list` と `search` は配列、`grep` は `hits` と `missing`、`index` は更新件数や警告を返します。

### 台帳の更新と取り扱い

`init` は台帳がなければ空の台帳を作成します。`sync`、`apply`、`clone` ではリンク同期時に更新します。クローン内の変更を反映するには `gsec index`、または検索時に `--refresh` を使います。設定、HEAD、リンク状態、対象ファイルのサイズや時刻を比較し、変更のない項目を再利用します。台帳がない場合や設定が変わった場合は、通常の検索でもメモリ上で補います。壊れた台帳は `gsec index --rebuild` で再作成できます。

Node.js の依存名とスクリプト名、Go・Rust・Python の主な依存名、設定ファイルに基づく技術の候補を収集します。子パッケージは `package.json` の workspaces と `pnpm-workspace.yaml` の明示パスや `apps/*` 形式に対応します。`**` など複雑なパターンは対象外です。1 MiB を超えるファイルの本文は読み込みません。

`.ghq-sector/index.json` は各マシンで再作成し、Git の管理対象から外してください。ソース全文、スクリプト本文、依存先 URL、環境変数ファイルは保存しません。説明や README の抜粋、非公開の名前が含まれ得るため、機密情報を説明やタグに書かないでください。台帳の更新と検索は設定のフックやプロジェクトのスクリプトを実行しません。

## コマンド

### `gsec init`

config file を作成し、workspace root と category directory を準備し、必要ならそのまま editor を開きます。

```bash
gsec init
gsec init --ghq-root ~/ghq --workspace-root ~/workspace/sector --yes
```

オプション:

- `--ghq-root <path>`: `ghq` の root directory を指定
- `--workspace-root <path>`: workspace root を指定
- `--yes`: 対話をスキップして default を使う

### `gsec context`

```bash
gsec context
gsec context --json --config ./ghq-sector.config.json
```

引数を省略すると、設定から生成する `AGENTS.md` の管理部分を標準出力に表示します。クローン、ファイルの書き込み、フックの実行は行いません。`--json` では `workspaceRoot`、`ghqRoot` と、設定順に各リポジトリの `path`、`repository`、`description`、`instructions` を含む `repos` を返します。未取得のリポジトリも含むため、実際のリンク状態は `gsec doctor` で確認してください。

### `gsec sync`

現在の config から symlink、resources、`.code-workspace` を再生成します。

```bash
gsec sync
```

Sync は repository と skill のリンク計画全体を、リンク変更前に検査します。`workspaceRoot` 外の宛先、workspace 内の親 symlink、重複・包含関係にあるリンク宛先、実ファイル・実ディレクトリ（空を含む）との衝突を拒否し、保護したパスと理由を表示します。`workspaceRoot` は実ディレクトリを指定してください。root 自体が symlink の場合は、その実体のパスを指定します。

設定された source をすでに指すリンクは、source が存在しない壊れたリンクも含めて保持します。別のリンク先へ更新できるのは、現在のリンク先が `.ghq-sector/repo-links-manifest.json` または `agent-skills-manifest.json` に記録された source と一致する場合だけです。設定から外したリポジトリと不要になったスキルは、記録された宛先と実際のリンク先が一致する symlink を復旧用に退避します。従来のパスだけの skill manifest では管理対象と確認できないため、不要なエントリーは手動確認用に保持します。衝突するエントリーの移動または設定の変更後に Sync / Apply を再実行してください。この保護の対象は管理リンクとその metadata です。設定済み resources のコピーと hooks のコマンド実行は引き続き設定どおりに行います。

設定した repo の source が存在しない場合、既存の管理リンクが実際に指す source を manifest に保持します。存在しない変更予定の source に管理権限を与える記録は作りません。大文字・小文字の区別は workspace のボリューム内に一時ディレクトリを作って検査し、すぐに片付けます。

Sync は `.ghq-sector-sync.lock` ディレクトリで排他制御し、CLI と編集 UI の repository / skill 管理リンク同期が同時に進行することを防ぎます。resources のコピー、`.code-workspace` と `AGENTS.md` の生成はこの排他制御の対象外です。異常終了後に残った場合は、実行中の Sync がないことと内容を確認してから手動で取り除いてください。管理リンクの置換と stale cleanup は、元のエントリーを同じ親ディレクトリ内の非公開な `.ghq-sector-retired-*/entry` へ原子的に移し、その実体を確認したうえで復旧用に保持します。退避ディレクトリは自動削除しません。不要になったら手動で確認・削除してください。symlink のリンク先を再帰的に辿ったり削除したりしないでください。退避された相対 symlink は元のリンク文字列を保持しており、退避先では別のパスに解決される可能性があります。使用前に元の親ディレクトリへ戻してください。

リンク更新の瞬間に他のアプリが実ファイル・ディレクトリへ差し替えた場合も、移された実体を保持して Sync を中断し、復旧先を表示します。宛先が空いていれば、ファイルは排他的な hardlink、ディレクトリは復旧先への symlink でアクセスを戻します。別のエントリーが新たに作られていれば上書きしません。排他制御の対象は ghq-sector の管理リンク同期です。外部アプリによる親ディレクトリの変更までは制御できないため、Sync 中は workspace の親ディレクトリを移動しないでください。複数プロセスにまたがるトランザクションや、親ディレクトリを同時に差し替えるプロセスに対する完全な保証は提供しません。

### `gsec apply`

config の完全な状態を反映します。`ghq` 内に不足している repository を揃え、workspace を sync し、config file を workspace root にコピーします。

```bash
gsec apply
```

editor の **Apply** 操作と同等の処理を CLI から実行したいときに使います。

### `gsec clone`

`ghq` で repository を取得し、config に追加して workspace を同期します。

```bash
gsec clone owner/repo
gsec clone repo --owner owner --category projects
gsec clone github.com/owner/repo --provider github.com
```

受け付ける repository 形式:

- `provider/owner/name`
- `owner/name`
- `name` + `--owner` または `defaults.owner`

オプション:

- `--category <name>`: category を指定
- `--owner <name>`: shorthand repo 名に対する owner を上書き
- `--provider <name>`: shorthand repo 名に対する provider を上書き
- `--yes`: owner 選択を省略し、active/default account を可能な範囲で使う

### `gsec doctor`

環境、config、resource path、workspace の状態を検証します。
GitHub の認証状態を取得できない場合は、警告を表示してローカルの診断を続けます。

```bash
gsec doctor
```

確認内容:

- `ghq` と `gh` が利用可能か
- config が妥当で category 整合性が取れているか
- resource の source / target path
- code-workspace の生成状態
- 既存 repository に対する symlink と source path の健全性

### `gsec edit`

設定UIは任意で導入できます。`init` から開く場合も含め、初回の確認で `y` を入力すると、CLIと同じバージョンの `ghq-sector-ui` を registry.npmjs.org から取得します。CLIはハッシュを確認してから `tar` で展開し、パッケージのスクリプトは実行しません。Enter で見送っても、作成した設定は残ります。

保存先は `$XDG_CACHE_HOME/ghq-sector/ui/<version>`（既定は `~/.cache/ghq-sector/ui/<version>`）です。次回からは保存したファイルを検証し、オフラインでも起動できます。非対話環境ではダウンロードしないため、先に対話端末で `gsec edit` を実行してください。

ローカルの config editor UI を起動します。エディタは [visual-json](https://github.com/vercel-labs/visual-json) を使って構築されています。

```bash
gsec edit
gsec edit --config ./ghq-sector.config.json --no-open
gsec edit --host localhost --port 4173
```

オプション:

- `--config <path>`: config file の path、または config を含む directory
- `--host <host>`: editor server の bind host
- `--port <port>`: editor server の bind port
- `--no-open`: ブラウザを自動で開かない

editor の bind は `127.0.0.1` / `::1` / `localhost` のみです。`0.0.0.0` などは起動前に拒否します。表示された URL をそのまま開いてください。全 API で Host と同じ Origin を検証します。Origin がないブラウザの same-origin fetch は許可し、それ以外のローカルクライアントには `X-Ghq-Sector-Request: 1` を要求します。読み取りも cross-site request は拒否します。全応答に CSP `frame-ancestors 'none'` と `X-Frame-Options: DENY` を付け、フレーム埋め込みを拒否します。

Save / Preview / Apply / repo ドラフト提案は UTF-8 の `application/json`、最大 1 MiB です。不正 JSON・schema は 400、サイズ超過は 413、Content-Type 不一致は 415 を返します。repo 提案は `{config: currentDraft, repo: optionalRepo}` を受け、ファイル保存せずドラフトを返します。Save / Apply 中は同じ設定への競合 API に 409 busy を返します。設定に隣接する `<config-file>.editor-lock` を排他的に作成し、別プロセス・別ポートの編集サーバー間でも保護します。外部 CLI や手動ファイル編集は含みません。異常終了で残った lease は、記録された PID が停止済みか確認してから、その lease ファイルだけを手動で削除してください。既存 lease を自動削除しません。

Apply 途中失敗は内部例外の詳細を伏せ、完了した stage と失敗 stage、`configSaved` を返します。失敗 stage は一部を変更済みの場合があり、完了した操作を巻き戻しません。workspace と Doctor の結果を確認してから hooks / Apply を再実行してください。

Save / Apply では、`GET /api/config` で取得した設定のリビジョンを `If-Match` に指定します。指定がない場合は `428`、保存済みの設定が変わっている場合は `412` を返します。編集画面は競合を表示し、編集中の内容を保持します。Preview は設定上のリンク先の重複を表示し、Apply は保存前にワークスペースの実体も確認します。

## Config file

`gsec init` はデフォルトで `ghq-sector.config.json` を生成します。

代表的なフィールド:

- `ghqRoot`
- `workspaceRoot`
- `categories`
- `defaults`
- `repos`
- `resources`
- `hooks`
- `editor`
- `agentSkills`

### `agentSkills`

repository 内に分散した agent skill を `ghq-sector` で同期したい場合は、この設定を有効にします。

```json
{
  "agentSkills": {
    "enabled": true,
    "providers": ["agents", "claude"]
  }
}
```

挙動:

- 各 repo の `<repo>/.agents/skills/*/SKILL.md` と `<repo>/.claude/skills/*/SKILL.md` だけを走査します
- 選ばれた skill を `workspaceRoot/.agents/skills/<skill>` と `.claude` 側の同等パスへ link します
- `frontmatter.name` が重複した skill は config の `repos` 順で winner を決めます
- skip された duplicate と parse/name warning を `workspaceRoot/.ghq-sector/agent-skills-report.json` と `.md` に出力します
- `gsec edit` の preview は read-only のままで、実際の link と report は apply / sync / clone 時だけ作成されます

## サポート

不具合報告や機能要望は GitHub Issues を利用してください。

## ライセンス

MIT
