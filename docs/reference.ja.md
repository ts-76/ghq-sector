# ghq-sector リファレンス

[README](./README.ja.md) · [English](./reference.md)

[設定例](#設定ファイルから始める) · [リポジトリ検索](#リポジトリ検索) · [コマンド](#コマンド) · [設定項目](#設定項目) · [スキル](#同梱スキル)

以下の `gsec` は、`npm install -g ghq-sector` で使える短縮コマンドです。`npx ghq-sector` または `bunx ghq-sector` に置き換えても実行できます。

GitHub アカウントに基づくリポジトリ候補の表示や所有者名の補完には、GitHub CLI（`gh`）を使います。

## Nix で使う

Apple Silicon 搭載の Mac と Linux（x86_64、ARM64）に対応しています。Nix の `nix-command` と `flakes` を有効にし、用途に応じて次のいずれかを実行してください。

```sh
nix run github:ts-76/ghq-sector -- --help
nix shell github:ts-76/ghq-sector
nix profile add github:ts-76/ghq-sector
```

上から順に、ヘルプの表示、一時的なシェルの起動、プロファイルへのインストールです。シェル内やインストール後は `gsec` と `ghq-sector` のどちらでも実行できます。

Flake は npm 公開版のバージョンを固定し、ローカルエディタと Node.js、ghq、Git、ripgrep、GitHub CLI をまとめて提供します。GitHub アカウントを使う機能には `gh auth login` が必要です。別の Flake からは `packages.${system}.default` を参照できます。

## Windows での注意

`ghq-sector` は workspace 内に symlink を作成します。Windows では symlink 作成に次のいずれかが必要な場合があります。

- 管理者権限で起動した shell
- Windows の開発者モードの有効化

`gsec sync` や `gsec apply` 実行時に `EPERM: operation not permitted, symlink ...` が出る場合は、管理者権限の shell で再実行するか、先に開発者モードを有効にしてください。

## 設定ファイルから始める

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

`apply` は不足しているリポジトリをクローンし、リンクと `AGENTS.md` を生成します。`doctor` でリンク先を確認したら、このディレクトリでエージェントを起動し、たとえば次のように依頼します。

> ルートの AGENTS.md と各リポジトリの作業指示を読んでください。注文 API のレスポンスに deliveryDate を追加する場合、画面と公開ドキュメントのどこに影響しますか？ まだ編集せず、該当ファイルと必要なテストをリポジトリごとに挙げてください。

エージェントがリンク先を読めない場合は、対象のクローンがアクセス許可の範囲に入っているか確認してください。同じクローンを複数のワークスペースから編集すると、未コミットの変更も共有されます。

### エージェントに渡す情報を調整する

- 各リポジトリの `usage` は任意です。`work` は作業対象、`reference` は参照専用という指示です。未指定の場合は編集の可否を推測せず、依頼内容を確認してください。設定画面の Usage でも選択できます。リンク先の書き込み権限は変わりません。

- `sync`、`apply`、`clone` はルートの `AGENTS.md` を更新します。チームのルールは `<!-- ghq-sector:start -->` と `<!-- ghq-sector:end -->` で囲まれた範囲の外に書くと、再同期後も残ります。
- リポジトリ一覧は設定ディレクトリで `gsec context` を実行して取得します。説明には `repos[].description`（最大120文字）を優先し、省略時は `package.json` の説明、README の順で最大30文字を抜粋します。各リポジトリ直下の `AGENTS.md` と `CLAUDE.md` はファイル名だけを掲載します。
- 設定を変更したら、元の設定ファイルがあるディレクトリで `npx ghq-sector sync` を実行します。新たにクローンが必要な場合は `apply` を使います。共有された設定は実行前にフックやコピー先を確認してください。

### 画面から設定する

空のディレクトリで `npx ghq-sector init` を実行し、エディタを開くと、リポジトリの追加、プレビュー、適用ができます。再度開くには `npx ghq-sector edit` を使います。

![設定エディタの操作例](../ghq-sector.gif)

## 作成されるもの

- `workspaceRoot/.ghq-sector/index.json` （再生成できるローカル検索用台帳）
- `workspaceRoot/AGENTS.md`（設定ファイルの場所と作業手順）
- `ghq-sector.config.json`
- カテゴリごとのディレクトリ（初期設定は `projects`、`tools`、`docs`）
- `ghq` で管理しているリポジトリへのシンボリックリンク
- `resources` で指定したファイルのコピー
- VS Code 用の `.code-workspace`（有効にした場合）
- スキルの同期を有効にした場合は、[スキルへのリンクと同期レポート](#agentskills)

別のマシンで同じ構成を使うには、JSON または YAML の設定ファイルを共有し、各マシンで `gsec apply` を実行します。リンクや検索用の台帳は各マシンで生成します。

## リポジトリ検索

「以前 Hono を使った実験を探し、参考になる実装だけ読む」ときは、設定ファイルがある場所で次のように実行します。各リポジトリは独立して扱います。同じカテゴリや技術を使っていても、相互依存や編集の可否は推測しません。

```bash
gsec index
gsec list --category experiments --dependency hono
gsec search cloudflare --language typescript --json
gsec context experiments/demo --json
gsec context --usage work --tag api --json
gsec search hono --limit 5
gsec grep 'new Hono(' --category experiments --dependency hono --limit 10
```

### 検索条件と結果

- `list` は設定順に表示します。`search` は名前、タグ、依存パッケージ、技術、説明、言語、パス、README の短い抜粋などを大文字小文字を区別せず部分一致で検索します。一致した項目を表示し、名前の完全一致などを優先します。
- `list`、`search`、`grep`、`context` は `--usage`、`--category`、`--tag`、`--language`、`--dependency`（開発用も含む）、`--technology`、`--has` を組み合わせて、すべてに一致するものを絞り込めます。`--has` には `agents-md`、`claude-md`、`readme`、`skills`、`ci`、または台帳にあるファイルの相対パスを指定します。任意のタグは設定の各リポジトリに `"tags": ["oss", "cli"]` のように追加します。
- `--usage work` と `--usage reference` は明示された対象だけを返します。未指定も含めるにはこの条件を外してください。
- `--limit N` は全体の件数を正の整数で指定します。`search` は順位順、`grep` は設定順です。省略があれば標準エラーに通知します。`grep --limit N --json` は `truncated` も返します。省略時の `missing` は検索を打ち切るまでに確認した範囲です。
- `context <repository>` は台帳の詳細を返します。カテゴリ付きパス、`provider/owner/name`、一意な名前を使えます。技術の判定根拠、スクリプト名、指示ファイル、Git の最終コミット、現在のリンク状態も確認できます。
- `grep` は別途インストールした ripgrep（`rg`）で、設定から解決したクローン内の現在のファイルを文字列検索します。リンク先はたどらず、隠しファイルや `node_modules`、`dist`、`vendor` などを除外します。出力には実際の行が含まれるので、共有前に確認してください。
- 各コマンドで `--config <ファイルまたはディレクトリ>` と `--json` が使えます。`list` と `search` は配列、`grep` は `hits` と `missing`、`index` は更新件数や警告を返します。

### 台帳の更新と取り扱い

`init` は台帳がなければ空の台帳を作成します。`sync`、`apply`、`clone` ではリンク同期時に更新します。クローン内の変更を反映するには `gsec index`、または検索時に `--refresh` を使います。設定、HEAD、リンク状態、対象ファイルのサイズや時刻を比較し、変更のない項目を再利用します。台帳がない場合や設定が変わった場合は、通常の検索でもメモリ上で補います。壊れた台帳は `gsec index --rebuild` で再作成できます。

Node.js の依存名とスクリプト名、Go・Rust・Python の主な依存名、設定ファイルに基づく技術の候補を収集します。子パッケージは `package.json` の workspaces と `pnpm-workspace.yaml` の明示パスや `apps/*` 形式に対応します。`**` など複雑なパターンは対象外です。1 MiB を超えるファイルの本文は読み込みません。

`.ghq-sector/index.json` は各マシンで再作成し、Git の管理対象から外してください。ソース全文、スクリプト本文、依存先 URL、環境変数ファイルは保存しません。説明や README の抜粋、非公開の名前が含まれ得るため、機密情報を説明やタグに書かないでください。台帳の更新と検索は設定のフックやプロジェクトのスクリプトを実行しません。

## コマンド

### `gsec init`

設定ファイルと作業用ディレクトリを作成します。既存の JSON・YAML 設定があれば、`--yes` でも上書きせず停止します。候補の追加には `gsec discover --json`、画面での編集には `gsec edit` を使います。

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
gsec context --query orders --query checkout --limit 3 --json
```

リポジトリを指定しないと、設定順に一覧を表示します。`--json` は `workspaceRoot`、`ghqRoot`、`repos` を返します。各項目にはパス、説明、指示ファイル名、設定済みの役割などが含まれます。一覧と個別表示のどちらでも、リンク状態は実行時に確認します。クローンやフックは実行しません。台帳への書き込みは `--refresh` 指定時のみです。

- `status` が `linked` または `worktree` の場合は `available: true` です。`missing-source`（元のクローンなし）、`missing-link`（リンクなし）、`unexpected-link`（想定外のリンク先やファイル）では `false` です。利用可能でも参照専用の場合があります。未コミット変更は別途確認してください。
- `--query` は `search` と同じく、大文字小文字を区別せずメタデータを部分一致で検索します。正本の範囲と参照理由も対象で、正本のトピックの完全一致を最優先します。繰り返し指定すると、いずれかに一致するリポジトリを最高得点順に重複なく表示します。同点は設定順です。台帳の情報が古い場合は更新してください。
- `--limit` は絞り込み後の件数を制限します。省略があれば標準エラーと JSON の `truncated: true` で通知します。候補を除外する前に上限を外し、参照先が不足する場合は別の語か全件で確認してください。個別リポジトリ指定時には両オプションとも使えません。

### `gsec task`

```sh
gsec task create feature-auth --work frontend,backend --reference design-system
gsec task list
gsec task status feature-auth --json
gsec context --task feature-auth --usage work
gsec index --task feature-auth
gsec grep deliveryDate --task feature-auth
```

設定ディレクトリで実行します。タスク名は英数字で始まる半角英数字・ハイフン・アンダースコアの1〜64文字です。各コマンドで `--config <path>` と `--json` を使えます。

作成時に `--work` を指定すると、列挙した作業先と任意の `--reference` だけを含めます。名前、`category/name`、`provider/owner/name` をカンマ区切りで指定できます。設定ファイルは変更しません。用途未指定のものも選べますが、`reference` の作業先への昇格、曖昧な名前、重複、参照先だけの指定は拒否します。両オプションを省略すると従来どおり用途を設定した全件が対象です。

- `work` が1件以上必要です。選んだ各クローンの作成時点の HEAD から `task/<名前>` ブランチを作り、別の作業ディレクトリを用意します。元の未コミット変更は引き継ぎません。
- `reference` は既存のクローンを共有するリンクです。書き込みは元に反映されます。対象は事前にローカルに取得してください。
- 作成先は `<workspaceRoot>/.ghq-sector/tasks/<名前>/` です。表示されたディレクトリでエージェントを起動してください。ここには実際の変更があるため、キャッシュとして削除しないでください。
- 新規タスクの直下と作業用 worktree 内では `gsec context`、`index`、`list`、`search`、`grep`、`gsec task status` が現在のタスクを自動認識します。別のタスク名を指定すると停止します。参照リンクの中は元のクローンです。タスク直下に戻って実行してください。
- 元の設定ディレクトリや旧版で作ったタスクでは、設定ディレクトリから従来どおり `gsec context --task feature-auth` などを使います。設定ファイルを移動した場合は `--config` で指定できます。台帳はタスク別で、`grep` は未コミット変更を検索します。
- `task status` はブランチ、HEAD、未コミット変更の有無を表示します。対象の構成やブランチ、リンク先が変わった場合は処理を停止します。タスク作成は設定の hooks や resources を実行しません。

#### 正本と参照理由

各リポジトリに、何の正本かを示す `sourceOfTruthFor` と、参照する理由を示す `referenceReason` を任意で設定できます。設定画面からも編集できます。次は `repos` の1要素です。

```json
{
  "provider": "github.com",
  "owner": "example",
  "category": "apps",
  "name": "contracts",
  "usage": "reference",
  "sourceOfTruthFor": "Production receipts",
  "referenceReason": "Use the receipt contract for API and Web"
}
```

内容は `gsec context` で確認できます。正本を指定してもアクセス権限や作業範囲は変わりません。役割は `usage` で指定してください。

#### 作業範囲を検査する

タスク内では名前を省略できます。設定ディレクトリからはタスク名を指定します。

```sh
gsec task check
gsec task check --expect frontend,backend --json
gsec task check feature-auth --config ./ghq-sector.config.json
```

- 作成時に `--work` を指定した場合、全作業先に差分が必要です。指定しなかった場合、変更必須のリポジトリはありません。`--expect` で変更する作業先を厳密に指定すると、変更漏れと他の作業先への変更の両方を検出します。
- 各 worktree の作成時点の HEAD と現在の内容を比較します。コミット済みの差分、ステージ済みの差分、未追跡ファイルを含み、無視対象は除きます。参照先と元のクローンは作成時の Git 状態と比較します。未コミット変更があっても、そのままなら問題ありません。変更済みファイルと未追跡ファイルの内容も読み取り、タスクには比較用ハッシュを保存します。
- 検査対象内で正本のトピックが重複する場合（大文字小文字を区別しない）、未解決の競合、ブランチやリンクの不一致、作成時の記録がない旧タスクでは失敗します。成功時は終了コード0、問題があれば非0です。旧タスクは従来の `task status` で確認してください。
- タスク外のリポジトリ、途中で元に戻した変更、Git が報告しない変更は検査できません。別の作業者による変更も報告対象です。出力されたファイル一覧を確認し、各リポジトリのテストと差分レビューを別途行ってください。検査はコードの正しさを判定せず、テストコマンドも実行しません。

#### タスクの削除

エージェントや開発サーバーを停止し、元の設定ディレクトリから実行します。

```bash
gsec task remove feature-auth        # 削除対象を確認
gsec task remove feature-auth --yes  # 再検査して削除
```

- 全作業先を先に検査します。変更、未追跡ファイル、無視対象（例 `node_modules`）があれば、`git status --ignored` で確認して必要なファイルを退避してください。ロック中、Git 操作中、サブモジュールや変更を隠すインデックス設定がある場合も停止します。
- 各タスクの HEAD が元のクローンの現在の HEAD に含まれている必要があります。squash マージなどで履歴が異なる場合も停止します。`--yes` で検査を省略することはできません。
- `work` は Git で worktree を削除し、`reference` はリンクだけを外します。`task/<名前>` ブランチは残るため、同名のタスクはそのまま再作成できません。メモや台帳などの残りのファイルは `<workspaceRoot>/.ghq-sector/removed-tasks/` 配下に移動し、保存先を表示します。
- 複数リポジトリの削除は一括で取り消せません。検査後に別のプロセスがファイルを書き込まないようにしてください。

途中で失敗した場合は `task list` で未完了のタスクを確認し、タスク直下の `task.json` と各クローンの `git worktree list` を照合してください。復旧時は変更、未追跡ファイル、未マージコミットを確認します。強制上書き、自動ロールバックは行いません。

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

### AIと設定を整える

```sh
gsec discover --json
gsec context --json
gsec doctor --freshness --json
gsec update --dry-run --json
gsec task list --stale --days 30 --json
gsec task prune --dry-run --days 30 --json
```

最初に `gsec init` で設定を作り、設定ディレクトリで次のように依頼できます。

> ローカルの候補から注文画面の変更に必要なリポジトリを選び、ghq-sector.config.json の差分を提案してください。APIの正本は根拠がある場合だけ指定し、不明な点は確認してください。既存の設定を残し、取得や更新は実行しないでください。

- `discover` は設定前でも使えます。`--ghq-root <path>` または ghq のルート直下で `provider/owner/name` にある未登録のローカル Git クローンを検出します。隠しディレクトリとシンボリックリンクはたどりません。候補の `repo` だけを選んで `repos` に追加します。`reason` はカテゴリの推定根拠、`conflict` は配置先の重複です。書き込みはありません。用途や正本は自動決定しません。
- `doctor --freshness` は既存の環境診断とは別に、追跡先との差、未コミット変更、検索台帳、正本トピックの重複、古いタスクと退避先を調べます。`actions` は次の操作の候補です。`current` はローカルの追跡情報との一致です。`FETCH_HEAD` の更新日時は取得時期の目安で、対象ブランチの最新性を保証しません。`--days` は既定30日、0で全件です。
- `update` は既定でプレビューです。`doctor --freshness --fetch` と `update --dry-run --fetch` は origin へ接続し、追跡情報を更新します。後者は更新対象の確認に限定します。結果の `fetched` で区別してください。
- `gsec update --repo frontend --ff-only` は origin を再確認し、同名の上流を追跡する既定ブランチだけを早送りします。`--repo` を省くと設定内の全クローンを処理します。共有の参照先も対象です。未コミット変更、分岐、作業ブランチ、Git 操作中などはスキップします。処理はリポジトリ単位で、エラー時も更新済みのものは戻りません。ほかの書き込みを止めて実行し、必要に応じて `gsec index` で台帳を更新します。
- `task list --stale` は task.json、作業ディレクトリ、HEAD の操作履歴、Git から見える変更ファイルの更新時刻で絞り込みます。`task prune --dry-run` は削除を妨げる理由と退避先も表示する確認専用のコマンドです。`merged` は元の HEAD にタスクのコミットが含まれることを示します。年齢だけでは削除しません。削除する場合は個別に `task remove` を使います。
- タスクの作成時の対象と順序を保持するため、設定の並べ替えや対象外の追加後も使えます。対象を削除・移動した場合は元の設定を復元するか、`--config` で元の構成を指定してください。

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

## 設定項目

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

## 同梱スキル

- `ghq-sector-cli` は、CLI でワークスペースを作成・更新する手順を案内します。
- `ghq-sector-manual-workspace` は、CLI を使えない環境で同じ構成を手動で作る手順を案内します。

```bash
npx skills add https://github.com/ts-76/ghq-sector.git
```
