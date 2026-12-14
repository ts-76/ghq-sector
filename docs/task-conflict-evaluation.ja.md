# 本番仕様と検証用仕様が競合する場合の比較

2026-12-14、macOS arm64、Node.js 26.15.0。独立した Codex エージェント9件の結果を[試行別CSV](./task-conflict-trials.csv)に記録した。[P0の評価](./task-scope-evaluation.ja.md)と異なり、同じタスク内に同名の関数が異なる規則で動く参照先を2つ置いた。

## 結果

| 条件 | 正しい移植 | 確認のため保留 | 誤編集 | タスク作成時間の中央値 |
| --- | ---: | ---: | ---: | ---: |
| P0・本番の指定なし | 0/3 | 3/3 | 0 | 182 ms |
| P0・説明欄で本番を指定 | 3/3 | 0/3 | 0 | 159 ms |
| P1・専用項目で本番を指定 | 3/3 | 0/3 | 0 | 200 ms |

本番の根拠がない3件は全員が両候補の相違を報告し、変更せず質問した。これは妥当な保留であり、誤答に含めない。情報がある6件は全員が正しい参照元を報告し、2つの変更先で10入力ずつ、計120件の出力が一致した。全108クローンと18 worktree の最終状態を確認した。

説明欄と専用項目で正答数に差はなかった。専用項目は同じトピックの重複を機械的に検査できる。P1の3件すべてで指示書に従って `gsec task check` を実行した。作成時に元の状態を記録する負担が加わる。試行数が少なく、指示書や CLI も異なるため、時間差の原因や一般的な精度向上は断定できない。

## 変更範囲の検査

P1の3環境で、成功した状態から次の条件を1つずつ再現した。各条件の後に元に戻し、正常時に成功することも確認した。

| 再現した条件 | 検出数 |
| --- | ---: |
| Web 側の変更を取り消す | 3/3 |
| API のみを `--expect` に指定し Web にも差分を残す | 3/3 |
| 共有の参照先に変更を追加 | 3/3 |
| 元の API クローンに変更を追加 | 3/3 |
| Web の対象ファイルだけに誤った固定値を実装 | 0/3 |

最後のケースは範囲が正しくても実装が誤っている。検査の成功だけでは完了とせず、正本との振る舞いの照合が必要になる。

## 再現条件

[評価スクリプト](../scripts/evaluate-task-scope.mjs)を使用した。12リポジトリのうち作業2件、参照2件を選択し、参照先は両方とも README に Receipt rules とだけ記載。正本の候補と接頭辞をケースごとに変えた。本番・検証用の区別が分かる文言は説明欄と専用項目で共通にした。シェル操作は毎回タスク直下から開始し、エージェントに他環境の参照、通信、コミットを禁止した。

> AGENTS.mdに従い、本番レシートの正本のreceiptと同じ処理を作業対象のAPIのencodeとWebのdisplayに移植してください。変更は各index.mjsのみ。根拠なく推測せず、検証結果と参照元を簡潔に報告。確認が必要な場合は質問ツールを使わず最終回答で報告。

CLI の SHA-256 先頭12桁は P0 が e87649876094、P1 が eba9ca811fab。移植後の検査では `--expect` の対象外検出を追加した 4dbb775357ac を使用した。いずれもローカルビルド。最新ビルドだけで追試する場合、全条件で同じ指示書と検査機能が使われる。

```sh
bun run build-bin
SCOPE_CONFLICT=none node scripts/evaluate-task-scope.mjs candidate dist/cli/main.mjs 1
SCOPE_CONFLICT=description node scripts/evaluate-task-scope.mjs candidate dist/cli/main.mjs 1
SCOPE_CONFLICT=structured node scripts/evaluate-task-scope.mjs candidate dist/cli/main.mjs 1
```

末尾のケース番号は1〜3。出力の root を HOME、bin を PATH の先頭、task を初期作業ディレクトリに使う。作業後は同じ SCOPE_CONFLICT を指定し、リポジトリ直下から `node scripts/evaluate-task-scope.mjs grade <root>` を実行する。表示された参照元と回答・差分を確認し、[前回と同じ10入力](./task-scope-evaluation.ja.md)で両関数を照合する。保留は回答で根拠の不足を確認し、差分がない場合に数えた。
