# Linux コマンド練習

Linux のコマンドを、ブラウザの中の練習用ターミナルで打って覚える Web アプリ。

- 公開先: https://iiiitiiitiiti.github.io/linux-command/
- 中身: レッスン11本（説明 → お題 → 打つ → 自動で合否）、自由に試す画面、目的別の早見表
- 作り: Vite + React + TypeScript。シェルは `src/shell/` の自作（仮想ファイルシステム。本物の OS には触れない）
- 進み具合はブラウザの localStorage にだけ保存する

## 開発

```bash
npm install
npm run dev      # http://localhost:5173/linux-command/
npm test         # シェルの単体テストと、全ステップが模範解答で合格するかの検査
npm run lint && npm run build
```

main へ push すると GitHub Actions が Pages へ公開する。

## レッスンを足すとき

`src/data/lessons.ts` にステップを足す。判定は「打った結果の解析（コマンド名・オプション・パス）」か「ファイルの状態」で書き、文字列の完全一致にしない。`tests/lessons.test.ts` の別解・誤答の表にも足す。

設計の経緯は [docs/DESIGN.md](docs/DESIGN.md)。
