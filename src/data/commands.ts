export type Example = { cmd: string; desc: string };
export type Entry = {
  /** 早見表の見出し。コマンド名か記号・キー */
  key: string;
  summary: string;
  examples: Example[];
};
export type Category = { title: string; entries: Entry[] };

export const CHEATSHEET: Category[] = [
  {
    title: "場所を知る・移動する",
    entries: [
      { key: "pwd", summary: "いまいる場所（フォルダ）を表示する", examples: [{ cmd: "pwd", desc: "例: /home/you" }] },
      {
        key: "ls",
        summary: "フォルダの中身を一覧にする",
        examples: [
          { cmd: "ls", desc: "いまの場所の中身" },
          { cmd: "ls -l", desc: "権限・大きさ・日時つきで" },
          { cmd: "ls -a", desc: ". で始まる隠しファイルも" },
          { cmd: "ls -lh", desc: "大きさを 4.0K のように読みやすく" },
          { cmd: "ls site", desc: "site フォルダの中身" },
        ],
      },
      {
        key: "cd",
        summary: "場所を移動する",
        examples: [
          { cmd: "cd site", desc: "site フォルダへ入る" },
          { cmd: "cd ..", desc: "1つ上へ戻る" },
          { cmd: "cd ~", desc: "自分の家（ホーム）へ戻る。cd だけでも同じ" },
          { cmd: "cd /var/log", desc: "/ から始まる道順で移動" },
          { cmd: "cd -", desc: "直前にいた場所へ戻る" },
        ],
      },
    ],
  },
  {
    title: "中身を見る",
    entries: [
      {
        key: "cat",
        summary: "ファイルの中身を全部表示する",
        examples: [
          { cmd: "cat memo.txt", desc: "memo.txt を表示" },
          { cmd: "cat -n memo.txt", desc: "行番号つきで" },
        ],
      },
      {
        key: "less",
        summary: "長いファイルを1画面ずつ読む。q で閉じる",
        examples: [{ cmd: "less logs/access.log", desc: "読み終えたら q" }],
      },
      {
        key: "head",
        summary: "ファイルの先頭だけ表示する",
        examples: [
          { cmd: "head logs/access.log", desc: "先頭10行" },
          { cmd: "head -n 3 logs/access.log", desc: "先頭3行" },
        ],
      },
      {
        key: "tail",
        summary: "ファイルの末尾だけ表示する",
        examples: [
          { cmd: "tail -n 5 logs/access.log", desc: "最後の5行" },
          { cmd: "tail -f logs/access.log", desc: "増えていく行を見張り続ける。Ctrl+C で止める" },
        ],
      },
    ],
  },
  {
    title: "作る・消す",
    entries: [
      {
        key: "mkdir",
        summary: "フォルダを作る",
        examples: [
          { cmd: "mkdir backup", desc: "backup フォルダを作る" },
          { cmd: "mkdir -p a/b/c", desc: "途中のフォルダもまとめて作る" },
        ],
      },
      { key: "touch", summary: "空のファイルを作る", examples: [{ cmd: "touch todo.txt", desc: "todo.txt を作る" }] },
      {
        key: "rm",
        summary: "消す。ゴミ箱には入らず元に戻せない",
        examples: [
          { cmd: "rm old.txt", desc: "ファイルを消す" },
          { cmd: "rm -r old", desc: "フォルダを中身ごと消す" },
          { cmd: "rm -i old.txt", desc: "消す前に確かめる（本物で使う）" },
        ],
      },
      { key: "rmdir", summary: "空のフォルダを消す", examples: [{ cmd: "rmdir empty", desc: "中身があると消せない" }] },
    ],
  },
  {
    title: "写す・動かす",
    entries: [
      {
        key: "cp",
        summary: "コピーする",
        examples: [
          { cmd: "cp memo.txt memo-copy.txt", desc: "別の名前で写す" },
          { cmd: "cp memo.txt backup/", desc: "フォルダの中へ写す" },
          { cmd: "cp -r site site-old", desc: "フォルダを丸ごと写す" },
        ],
      },
      {
        key: "mv",
        summary: "動かす・名前を変える",
        examples: [
          { cmd: "mv memo.txt notes.txt", desc: "名前を変える" },
          { cmd: "mv notes.txt backup/", desc: "フォルダの中へ動かす" },
        ],
      },
      {
        key: "*",
        summary: "「なんでも」を表す記号。まとめて指定できる",
        examples: [
          { cmd: "ls site/css/*.css", desc: ".css で終わるもの全部" },
          { cmd: "cp *.txt backup/", desc: ".txt を全部 backup へ" },
        ],
      },
    ],
  },
  {
    title: "ファイルに書く",
    entries: [
      { key: "echo", summary: "文字を表示する", examples: [{ cmd: 'echo "こんにちは"', desc: "そのまま表示" }] },
      {
        key: ">",
        summary: "結果をファイルに書く（中身は上書き）",
        examples: [{ cmd: 'echo "メモ" > todo.txt', desc: "todo.txt を「メモ」だけにする" }],
      },
      {
        key: ">>",
        summary: "結果をファイルの最後に書き足す",
        examples: [{ cmd: 'echo "2行目" >> todo.txt', desc: "前の中身は残る" }],
      },
    ],
  },
  {
    title: "探す",
    entries: [
      {
        key: "grep",
        summary: "文字を含む行を探す",
        examples: [
          { cmd: "grep 404 logs/access.log", desc: "404 を含む行" },
          { cmd: "grep -i error logs/app.log", desc: "大文字小文字を区別しない" },
          { cmd: "grep -n TODO memo.txt", desc: "行番号つきで" },
          { cmd: "grep -r logo site", desc: "フォルダの中を全部探す" },
          { cmd: "grep -v 200 logs/access.log", desc: "含まない行" },
        ],
      },
      {
        key: "find",
        summary: "ファイルを名前で探す",
        examples: [
          { cmd: 'find . -name "*.css"', desc: "いまの場所から下にある .css" },
          { cmd: "find site -type d", desc: "フォルダだけ" },
        ],
      },
    ],
  },
  {
    title: "つなぐ・数える",
    entries: [
      {
        key: "|",
        summary: "左の結果を右のコマンドへ渡す（パイプ）",
        examples: [
          { cmd: "grep 404 logs/access.log | wc -l", desc: "404 の行が何行あるか" },
          { cmd: "ps aux | grep node", desc: "動いている node を探す" },
        ],
      },
      { key: "wc", summary: "行・単語・バイトを数える", examples: [{ cmd: "wc -l logs/access.log", desc: "行数" }] },
      {
        key: "sort",
        summary: "並べ替える",
        examples: [
          { cmd: "sort names.txt", desc: "あいうえお・ABC順" },
          { cmd: "sort -n -r", desc: "数の大きい順" },
        ],
      },
      {
        key: "uniq",
        summary: "続けて同じ行を1つにまとめる（先に sort する）",
        examples: [{ cmd: "sort ips.txt | uniq -c", desc: "同じ行が何回あるか数える" }],
      },
    ],
  },
  {
    title: "権限",
    entries: [
      {
        key: "chmod",
        summary: "読む(r)・書く(w)・実行する(x)の許可を変える",
        examples: [
          { cmd: "chmod +x deploy.sh", desc: "実行できるようにする" },
          { cmd: "chmod 644 index.html", desc: "自分は読み書き、他人は読むだけ" },
          { cmd: "chmod 755 deploy.sh", desc: "自分は全部、他人は読む・実行" },
        ],
      },
      { key: "./", summary: "いまの場所にあるファイルを実行する", examples: [{ cmd: "./deploy.sh", desc: "x の許可が要る" }] },
    ],
  },
  {
    title: "サーバーの様子",
    entries: [
      {
        key: "ps",
        summary: "動いているプログラム（プロセス）の一覧",
        examples: [{ cmd: "ps aux", desc: "全員分。PID は番号" }],
      },
      { key: "kill", summary: "プロセスを止める", examples: [{ cmd: "kill 1203", desc: "PID 1203 を止める" }] },
      { key: "du", summary: "フォルダの使っている容量", examples: [{ cmd: "du -sh logs", desc: "logs の合計を読みやすく" }] },
      { key: "df", summary: "ディスクの空き", examples: [{ cmd: "df -h", desc: "Use% が 100% に近いと危ない" }] },
      { key: "whoami", summary: "いま誰として入っているか", examples: [{ cmd: "whoami", desc: "例: you" }] },
      {
        key: "$",
        summary: "環境変数（設定の値）を使う",
        examples: [
          { cmd: "echo $HOME", desc: "自分の家の場所" },
          { cmd: "echo $PATH", desc: "コマンドを探しに行く場所の一覧" },
          { cmd: "env", desc: "全部見る" },
        ],
      },
      { key: "which", summary: "コマンドの本体がどこにあるか", examples: [{ cmd: "which ls", desc: "例: /usr/bin/ls" }] },
    ],
  },
  {
    title: "困ったとき",
    entries: [
      {
        key: "--help",
        summary: "コマンドの使い方を見る",
        examples: [
          { cmd: "ls --help", desc: "その場で短く" },
          { cmd: "man grep", desc: "説明書。q で閉じる" },
        ],
      },
      { key: "Tab", summary: "名前の続きを補う。2回押すと候補", examples: [{ cmd: "cat me", desc: "→ Tab で memo.txt" }] },
      { key: "↑", summary: "前に打ったコマンドを呼び出す", examples: [{ cmd: "history", desc: "打ったコマンドの一覧" }] },
      { key: "Ctrl+C", summary: "動いているものを止める・打ちかけを消す", examples: [{ cmd: "tail -f logs/access.log", desc: "止めるときに使う" }] },
      { key: "q", summary: "less や man を閉じる", examples: [{ cmd: "less memo.txt", desc: "閉じるときに q" }] },
      { key: ":q!", summary: "vim を保存せずに抜ける（Esc のあと）", examples: [{ cmd: "vim memo.txt", desc: "保存して抜けるなら :wq" }] },
      { key: "clear", summary: "画面をきれいにする", examples: [{ cmd: "clear", desc: "打った記録は消えない" }] },
    ],
  },
];

/** --help と man で出す短い説明 */
export const COMMAND_HELP: Record<string, { help: string }> = {};
for (const cat of CHEATSHEET) {
  for (const e of cat.entries) {
    if (!/^[a-z]+$/.test(e.key)) continue;
    const body = e.examples.map((x) => `  ${x.cmd.padEnd(32, " ")}${x.desc}`).join("\n");
    COMMAND_HELP[e.key] = { help: `${e.key} — ${e.summary}\n\n使い方の例:\n${body}` };
  }
}
COMMAND_HELP.vim = { help: "vim — 文字を書き換える道具。\n\n抜け方: Esc を押してから :q!（保存しない）か :wq（保存する）" };
COMMAND_HELP.man = { help: "man — コマンドの説明書を開く。q で閉じる\n\n  man ls" };
COMMAND_HELP.history = { help: "history — 打ったコマンドの一覧" };
