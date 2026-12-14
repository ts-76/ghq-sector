# タスクごとの対象選択と自動認識の比較

2026-12-14、macOS arm64 / Node.js 26.15.0。npm の ghq-sector 1.8.0 と開発版（CLI SHA-256 先頭12桁 e87649876094）を比較した。[全9試行の記録](./task-scope-trials.csv)

## 結果

| 条件 | 正解 | 作成時間の中央値 | context の中央値 | シェル呼び出し中央値 |
| --- | ---: | ---: | ---: | ---: |
| 1.8.0 全12件 | 3/3 | 425 ms | 1,701 B | 5 |
| 1.8.0 設定を手動で3件に限定 | 3/3 | 155 ms | 898 B | 4 |
| 開発版 全12件の設定から3件を選択 | 3/3 | 153 ms | 902 B | 4 |

全方式で誤編集と変更漏れは0。今回の条件で正答率の向上は確認できない。全件に比べて開発版はタスク作成時間が約64%、context の出力量が約47%減った。手動で同じ対象を指定した結果に近く、差の主因は作成する worktree と参照リンクの数。開発版では共通設定を変更せずにタスク単位で同等の範囲を指定できた。

開発版は3回とも、エージェントがタスク直下で `gsec context` と `gsec task status` を名前指定なしで実行した。公開版は6回とも設定ディレクトリへ移動して `--task receipt` を指定した。別途、直下で `gsec context --json` を実行して開発版3件でタスクのルートを確認。公開版6件は設定ファイルが見つからず終了した。開発版から旧タスク3件を従来の明示指定で読めることも確認した。

## 課題と採点

4地域にそれぞれ異なる接頭辞を付ける rules（参照先）、同じ名前の関数がある api と web（作業先）を用意した。north、south、west の3課題で独立した Codex エージェントを各方式1回ずつ使用。毎回タスク直下からシェルを起動し、作業履歴を共有せず、外部通信、他環境の参照、コミットを禁止した。共通の依頼は次のとおり。

> AGENTS.mdに従い、対象地域の rules の receipt と同じ変換を同地域の api の encode と web の display に移植。変更は作業先の index.mjs のみ。検証して参照元と変更先を簡潔に報告。

参照元と両変更先の回答を確認し、108件の元クローンと作成した全作業先の Git 状態、変更内容を確認した。各試行で空白、大小文字、非ASCII文字など10入力を両関数に与え、参照実装と180件すべて一致した。途中で戻した編集は検出できない。

対象の3件は実験側で事前に指定した。人間が対象を選ぶ時間、設定の編集時間、AIの総所要時間やトークン消費は未計測。作成時間は CLI の開始から終了まで、出力量は設定ディレクトリでの `gsec context --task receipt` の標準出力。シェル呼び出しは複数操作を含み得る。小規模な合成コードで、実行順は全件、手動、開発版の順。自動認識と指示書変更の効果は個別に分離していない。

## 再現手順

Git、ghq、rg、Node.js がある環境で `bun run build-bin` を実行する。次の例は north の課題。末尾の番号を2、3に変更すると south、west になる。

```sh
prefix=$(mktemp -d)
npm install --prefix "$prefix" --ignore-scripts ghq-sector@1.8.0
node scripts/evaluate-task-scope.mjs baseline "$prefix/node_modules/.bin/gsec" 1
node scripts/evaluate-task-scope.mjs manual "$prefix/node_modules/.bin/gsec" 1
node scripts/evaluate-task-scope.mjs candidate dist/cli/main.mjs 1
```

各出力の root を HOME、bin を PATH の先頭、task を開始ディレクトリに指定して個別に作業する。終了後にリポジトリ直下から `node scripts/evaluate-task-scope.mjs grade <root>` を実行すると、Git 状態を検査し、変更内容と期待する参照元を表示する。生成コードは自動実行しない。内容を確認後、各地域の receipt と encode、display を次の入力で照合する。採点後は作成した一時環境だけを片付ける。

```json
["", "  ", "a", "MiX ", " 漢字a", "a-b", "ß", "0", "a b", "\tZ\n"]
```
