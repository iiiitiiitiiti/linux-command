import type { FsSpec } from "../shell/fs";
import { Shell, type Parsed, type RunResult } from "../shell/shell";

export type CheckCtx = { sh: Shell; result: RunResult | null; line: string };

/**
 * 模範解答の1手。文字列はそのまま打って実行。
 * "TAB:cat me" は cat me まで打って Tab を押してから実行、"UP" は ↑ を押して実行、"CTRLC" は Ctrl+C。
 */
export type Action = string;

export type Step = {
  /** 説明。`…` はコードとして表示、空行で段落を分ける */
  body: string;
  /** お題。キーボードが出ても見える1行 */
  task: string;
  hint: string;
  answer: Action[];
  /** null は読むだけのステップ */
  check: ((c: CheckCtx) => boolean) | null;
};

export type Lesson = { id: string; title: string; goal: string; setup: () => Shell; steps: Step[] };

/* ---------- 練習用のファイル ---------- */

const ACCESS_LOG = [
  ["203.0.113.5", "09:12:03", "GET /index.html", 200, 5120],
  ["198.51.100.7", "09:12:41", "GET /css/style.css", 200, 2048],
  ["203.0.113.5", "09:13:10", "GET /about.html", 200, 3584],
  ["192.0.2.44", "09:15:22", "GET /favicon.ico", 404, 153],
  ["203.0.113.5", "09:16:05", "GET /images/logo.png", 200, 18432],
  ["198.51.100.7", "09:18:30", "GET /old-page.html", 404, 153],
  ["192.0.2.44", "09:21:12", "POST /contact", 500, 291],
  ["203.0.113.5", "09:22:48", "GET /index.html", 200, 5120],
  ["198.51.100.23", "09:25:01", "GET /js/main.js", 200, 4096],
  ["203.0.113.5", "09:27:36", "GET /favicon.ico", 404, 153],
  ["198.51.100.7", "09:30:14", "GET /index.html", 200, 5120],
  ["203.0.113.5", "09:31:59", "GET /about.html", 200, 3584],
] as const;

const accessLog = ACCESS_LOG.map(
  ([ip, t, req, code, size]) => `${ip} - - [01/Dec/2026:${t} +0900] "${req} HTTP/1.1" ${code} ${size}`,
).join("\n") + "\n";

const ips = ACCESS_LOG.map(([ip]) => ip).join("\n") + "\n";

const appLog = `2026-12-01 09:12:03 INFO  サーバーを起動しました
2026-12-01 09:15:22 WARN  favicon.ico がありません
2026-12-01 09:21:12 ERROR お問い合わせの送信に失敗しました
2026-12-01 09:21:13 INFO  再試行します
2026-12-01 09:21:14 error メールサーバーにつながりません
2026-12-01 09:30:00 INFO  定期バックアップが終わりました
`;

const BASE: FsSpec = {
  "/home/you/memo.txt": "今週やること\nTODO: ロゴを差し替える\nTODO: 問い合わせフォームを直す\n来週の打ち合わせは火曜\n",
  "/home/you/.bashrc": "# ログインしたときに読まれる設定\nexport LANG=ja_JP.UTF-8\nalias ll='ls -l'\n",
  "/home/you/site/index.html": '<!doctype html>\n<title>トップ</title>\n<img src="images/logo.png" alt="ロゴ">\n<a href="about.html">会社案内</a>\n',
  "/home/you/site/about.html": "<!doctype html>\n<title>会社案内</title>\n<p>ようこそ</p>\n",
  "/home/you/site/css/style.css": "body { margin: 0; font-family: sans-serif; }\n",
  "/home/you/site/css/print.css": "@media print { nav { display: none; } }\n",
  "/home/you/site/js/main.js": "console.log('hello');\n",
  "/home/you/site/images/logo.png": "（画像のデータ）\n",
  "/home/you/logs/access.log": accessLog,
  "/home/you/logs/app.log": appLog,
  "/home/you/logs/ips.txt": ips,
  "/home/you/deploy.sh": '#!/bin/bash\n# サイトを公開するスクリプト\necho "サイトを公開しました"\n',
  "/home/you/secret.txt": "パスワードのメモ（本当はこういうファイルを作らないこと）\n",
  "/var/log/nginx/error.log": "2026/12/01 09:21:12 [error] upstream timed out\n",
};

export function baseShell(extra: FsSpec = {}): Shell {
  return new Shell({ ...BASE, ...extra });
}

/* ---------- 判定の小物 ---------- */

const ran = (c: CheckCtx, name: string, flags: string[] = []): Parsed | undefined =>
  c.result?.parsed.find((p) => p.name === name && flags.every((f) => p.flags.has(f)));
const ranOn = (c: CheckCtx, name: string, file: string, flags: string[] = []) =>
  c.result?.parsed.some((p) => p.name === name && flags.every((f) => p.flags.has(f)) && p.paths.some((x) => x.endsWith("/" + file)));
const out = (c: CheckCtx) => (c.result?.out ?? "").replace(/\x1b\[[0-9;]*m/g, "");
const cwd = (c: CheckCtx) => c.sh.pwd();
const isFile = (c: CheckCtx, p: string) => c.sh.node(p)?.kind === "file";
const isDir = (c: CheckCtx, p: string) => c.sh.node(p)?.kind === "dir";
const gone = (c: CheckCtx, p: string) => c.sh.node(p) === undefined;
const ok = (c: CheckCtx) => (c.result?.code ?? 0) === 0;
const HOME = "/home/you";

/* ---------- レッスン ---------- */

export const LESSONS: Lesson[] = [
  {
    id: "where",
    title: "いまどこ？",
    goal: "今いる場所を知って、フォルダを行き来する",
    setup: () => baseShell(),
    steps: [
      {
        body: "黒い画面（ターミナル）では、いつもどこか1つのフォルダの中にいます。\n\n`pwd` は「今いる場所」を表示するコマンドです。下の欄に打って「実行」を押しましょう。",
        task: "pwd で今いる場所を表示する",
        hint: "p・w・d の3文字です",
        answer: ["pwd"],
        check: (c) => !!ran(c, "pwd"),
      },
      {
        body: "`/home/you` と出ました。/ で区切られた道順で、「家（home）の中の you というフォルダ」という意味です。ここを自分の家（ホーム）と呼びます。\n\n中に何があるかは `ls` で見ます。青い名前はフォルダです。",
        task: "ls で今いる場所の中身を見る",
        hint: "エル・エスの2文字です",
        answer: ["ls"],
        check: (c) => !!ran(c, "ls"),
      },
      {
        body: "`cd フォルダ名` で、そのフォルダへ移動します。cd は change directory（場所を変える）の略です。",
        task: "site フォルダへ移動する",
        hint: "cd と site の間に空白を1つ入れます",
        answer: ["cd site"],
        check: (c) => cwd(c) === `${HOME}/site`,
      },
      {
        body: "左の `you@server:~/site$` が変わりました。ここにも今いる場所が出ます。~ は自分の家の短い書き方です。\n\n1つ上のフォルダは `..`（点2つ）で表します。",
        task: "1つ上（家）へ戻る",
        hint: "cd .. です。cd と .. の間に空白",
        answer: ["cd .."],
        check: (c) => cwd(c) === HOME && !!ran(c, "cd"),
      },
      {
        body: "/ から始まる道順は、どこにいても同じ場所を指します。サーバーの記録（ログ）は `/var/log` によく置かれます。",
        task: "/var/log へ移動する",
        hint: "cd /var/log",
        answer: ["cd /var/log"],
        check: (c) => cwd(c) === "/var/log",
      },
      {
        body: "迷子になったら、`cd` だけを打つと家へ帰れます。`cd ~` でも同じです。",
        task: "cd だけを打って家へ戻る",
        hint: "cd の2文字だけで実行",
        answer: ["cd"],
        check: (c) => cwd(c) === HOME && !!ran(c, "cd"),
      },
    ],
  },
  {
    id: "keys",
    title: "楽に打つ",
    goal: "Tab と ↑ で、打つ量を減らす",
    setup: () => baseShell(),
    steps: [
      {
        body: "名前を全部打たなくても、途中まで打って Tab を押すと残りを補ってくれます。打ち間違いも減ります。\n\nスマホでは、キーボードの上の Tab ボタンを使います。",
        task: "cat me まで打って Tab を押し、実行する",
        hint: "「cat me」と打つ → Tab → memo.txt まで補われたら実行",
        answer: ["TAB:cat me"],
        check: (c) => c.sh.marks.tab && !!ranOn(c, "cat", "memo.txt"),
      },
      {
        body: "フォルダ名も補えます。フォルダのときは最後に / が付きます。",
        task: "cd si まで打って Tab で補い、site へ移動する",
        hint: "「cd si」→ Tab → 実行",
        answer: ["TAB:cd si"],
        check: (c) => c.sh.marks.tab && cwd(c) === `${HOME}/site`,
      },
      {
        body: "↑ を押すと、前に打ったコマンドが出てきます。同じコマンドをもう一度打つときや、少しだけ直したいときに使います。",
        task: "ls を実行したあと、↑ で呼び出してもう一度実行する",
        hint: "ls を実行 → ↑ ボタン → 実行",
        answer: ["ls", "UP"],
        check: (c) => {
          const h = c.sh.history;
          return c.sh.marks.historyUp && h.length >= 2 && h[h.length - 1] === h[h.length - 2];
        },
      },
      {
        body: "これまでに打ったコマンドは `history` で一覧にできます。",
        task: "history で打ったコマンドの一覧を見る",
        hint: "history",
        answer: ["history"],
        check: (c) => !!ran(c, "history"),
      },
      {
        body: "画面がいっぱいになったら `clear` で消せます。打った記録は消えません。",
        task: "clear で画面をきれいにする",
        hint: "clear",
        answer: ["clear"],
        check: (c) => !!ran(c, "clear"),
      },
    ],
  },
  {
    id: "look",
    title: "中身を見る",
    goal: "ファイルの中身と、一覧の詳しい情報を読む",
    setup: () => baseShell(),
    steps: [
      {
        body: "`cat ファイル名` で、ファイルの中身を全部表示します。",
        task: "memo.txt の中身を表示する",
        hint: "cat memo.txt（Tab で補うと楽です）",
        answer: ["cat memo.txt"],
        check: (c) => !!ranOn(c, "cat", "memo.txt") && ok(c),
      },
      {
        body: "`ls -l` のように、- で始まる部分を「オプション」と呼びます。コマンドの動きを変える追加の指示です。\n\n`-l` を付けると詳しく出ます。左から、権限・持ち主・大きさ（バイト）・更新日時・名前です。先頭が d ならフォルダです。",
        task: "ls -l で詳しい一覧を見る",
        hint: "ls と -l の間に空白",
        answer: ["ls -l"],
        check: (c) => !!ran(c, "ls", ["l"]),
      },
      {
        body: "名前が . で始まるファイルは、ふだんは隠れています。設定ファイルによく使われます。`-a` を付けると見えます。\n\nオプションは `ls -la` のようにまとめて書けます。",
        task: "ls -a で隠れたファイルも表示する",
        hint: "ls -a",
        answer: ["ls -a"],
        check: (c) => !!ran(c, "ls", ["a"]) && out(c).includes(".bashrc"),
      },
      {
        body: "長いファイルは、先頭だけ・末尾だけを見ると早いです。`head` は先頭、`-n 3` で3行だけです。",
        task: "logs/access.log の先頭3行を表示する",
        hint: "head -n 3 logs/access.log",
        answer: ["head -n 3 logs/access.log"],
        check: (c) => !!ranOn(c, "head", "access.log") && out(c).trim().split("\n").length === 3,
      },
      {
        body: "`tail` は末尾です。ログ（記録）は新しいものが下に足されるので、tail をよく使います。",
        task: "logs/access.log の最後の5行を表示する",
        hint: "tail -n 5 logs/access.log",
        answer: ["tail -n 5 logs/access.log"],
        check: (c) => !!ranOn(c, "tail", "access.log") && out(c).trim().split("\n").length === 5,
      },
      {
        body: "`less` は長いファイルを1画面ずつ読む道具です。本物では矢印キーで動かします。\n\n読み終わったら q（quit）で閉じます。q を知らないと抜けられずに困るので、ここで覚えましょう。",
        task: "less で logs/access.log を開き、q で閉じる",
        hint: "less logs/access.log を実行 → q を実行",
        answer: ["less logs/access.log", "q"],
        check: (c) => c.sh.marks.lessQuit,
      },
    ],
  },
  {
    id: "make",
    title: "作る・消す",
    goal: "フォルダとファイルを作って、消す",
    setup: () => baseShell(),
    steps: [
      {
        body: "`mkdir 名前` でフォルダを作ります。make directory の略です。",
        task: "backup というフォルダを作る",
        hint: "mkdir backup",
        answer: ["mkdir backup"],
        check: (c) => isDir(c, `${HOME}/backup`),
      },
      {
        body: "`touch 名前` で空のファイルを作ります。",
        task: "todo.txt という空のファイルを作る",
        hint: "touch todo.txt",
        answer: ["touch todo.txt"],
        check: (c) => isFile(c, `${HOME}/todo.txt`),
      },
      {
        body: "フォルダの中にフォルダを一度に作るときは `-p` を付けます。途中のフォルダも作ってくれます。",
        task: "work/2026/12 を一度に作る",
        hint: "mkdir -p work/2026/12",
        answer: ["mkdir -p work/2026/12"],
        check: (c) => isDir(c, `${HOME}/work/2026/12`),
      },
      {
        body: "`rm 名前` で消します。ゴミ箱には入らず、元に戻せません。本物では消す前に名前をよく確かめます。",
        task: "todo.txt を消す",
        hint: "rm todo.txt",
        answer: ["rm todo.txt"],
        check: (c) => gone(c, `${HOME}/todo.txt`) && isFile(c, `${HOME}/memo.txt`),
      },
      {
        body: "フォルダを中身ごと消すときは `-r` を付けます。r は「中までたどる」という意味です。",
        task: "work フォルダを中身ごと消す",
        hint: "rm -r work",
        answer: ["rm -r work"],
        check: (c) => gone(c, `${HOME}/work`) && isDir(c, `${HOME}/site`),
      },
    ],
  },
  {
    id: "copy",
    title: "写す・動かす",
    goal: "コピー・移動・名前の変更と、* でまとめて指定",
    setup: () => baseShell({ "/home/you/backup": null }),
    steps: [
      {
        body: "`cp 元 先` でコピーします。先にフォルダを書くと、その中へ同じ名前で写します。",
        task: "memo.txt を backup フォルダへコピーする",
        hint: "cp memo.txt backup/",
        answer: ["cp memo.txt backup/"],
        check: (c) => isFile(c, `${HOME}/backup/memo.txt`) && isFile(c, `${HOME}/memo.txt`),
      },
      {
        body: "フォルダを丸ごとコピーするときは `-r` が要ります。サイトを直す前の控えを取るときによく使います。",
        task: "site を site-old という名前で丸ごとコピーする",
        hint: "cp -r site site-old",
        answer: ["cp -r site site-old"],
        check: (c) => isFile(c, `${HOME}/site-old/index.html`),
      },
      {
        body: "`mv 元 先` は移動です。同じ場所で別の名前にすると、名前を変えたことになります。",
        task: "memo.txt の名前を notes.txt に変える",
        hint: "mv memo.txt notes.txt",
        answer: ["mv memo.txt notes.txt"],
        check: (c) => isFile(c, `${HOME}/notes.txt`) && gone(c, `${HOME}/memo.txt`),
      },
      {
        body: "先をフォルダにすると、その中へ動かします。",
        task: "notes.txt を backup フォルダへ動かす",
        hint: "mv notes.txt backup/",
        answer: ["mv notes.txt backup/"],
        check: (c) => isFile(c, `${HOME}/backup/notes.txt`) && gone(c, `${HOME}/notes.txt`),
      },
      {
        body: "`*` は「なんでも」を表します。`*.css` は「.css で終わるもの全部」です。",
        task: "site/css の中の .css を * で一覧にする",
        hint: "ls site/css/*.css",
        answer: ["ls site/css/*.css"],
        check: (c) => !!ran(c, "ls") && c.line.includes("*") && out(c).includes("print.css"),
      },
      {
        body: "コピーでも使えます。",
        task: "site の中の .html を全部 backup へコピーする",
        hint: "cp site/*.html backup/",
        answer: ["cp site/*.html backup/"],
        check: (c) => isFile(c, `${HOME}/backup/index.html`) && isFile(c, `${HOME}/backup/about.html`),
      },
    ],
  },
  {
    id: "write",
    title: "ファイルに書く",
    goal: "結果をファイルへ書き出す・書き足す",
    setup: () => baseShell(),
    steps: [
      {
        body: "`echo 文字` は、その文字をそのまま表示します。空白を含む文字は \"…\" で囲みます。",
        task: "echo で「こんにちは」と表示する",
        hint: 'echo "こんにちは"',
        answer: ['echo "こんにちは"'],
        check: (c) => !!ran(c, "echo") && out(c).includes("こんにちは"),
      },
      {
        body: "コマンドのあとに `> ファイル名` を付けると、画面に出るはずの結果をファイルへ書きます。ファイルが無ければ作ります。",
        task: "todo.txt に「牛乳を買う」と書く",
        hint: 'echo "牛乳を買う" > todo.txt',
        answer: ['echo "牛乳を買う" > todo.txt'],
        check: (c) => (c.sh.read(`${HOME}/todo.txt`) ?? "").includes("牛乳"),
      },
      {
        body: "`>` は前の中身を消して上書きします。最後に書き足すときは `>>` です。",
        task: "todo.txt に「卵を買う」を書き足す（牛乳の行は残す）",
        hint: 'echo "卵を買う" >> todo.txt',
        answer: ['echo "卵を買う" >> todo.txt'],
        check: (c) => {
          const t = c.sh.read(`${HOME}/todo.txt`) ?? "";
          return t.includes("牛乳") && t.includes("卵");
        },
      },
      {
        body: "中身を確かめましょう。",
        task: "todo.txt の中身を表示する",
        hint: "cat todo.txt",
        answer: ["cat todo.txt"],
        check: (c) => !!ranOn(c, "cat", "todo.txt") && out(c).includes("卵"),
      },
      {
        body: "echo だけでなく、どのコマンドの結果でも書き出せます。",
        task: "ls の結果を list.txt に保存する",
        hint: "ls > list.txt",
        answer: ["ls > list.txt"],
        check: (c) => (c.sh.read(`${HOME}/list.txt`) ?? "").includes("memo.txt"),
      },
    ],
  },
  {
    id: "search",
    title: "探す",
    goal: "ファイルの中の文字と、ファイルそのものを探す",
    setup: () => baseShell(),
    steps: [
      {
        body: "`grep 文字 ファイル` で、その文字を含む行だけを出します。ログで問題を探すときの基本です。\n\nアクセスログの 404 は「ページが見つからない」という意味です。",
        task: "logs/access.log から 404 を含む行を探す",
        hint: "grep 404 logs/access.log",
        answer: ["grep 404 logs/access.log"],
        check: (c) => !!ran(c, "grep") && c.result?.parsed.some((p) => p.operands[0] === "404") === true && out(c).includes("404"),
      },
      {
        body: "`-i` を付けると、大文字と小文字を区別せずに探します。app.log には ERROR と error が混ざっています。",
        task: "logs/app.log から error を大文字小文字を問わず探す",
        hint: "grep -i error logs/app.log",
        answer: ["grep -i error logs/app.log"],
        check: (c) => !!ranOn(c, "grep", "app.log", ["i"]) && out(c).trim().split("\n").length >= 2,
      },
      {
        body: "`-n` を付けると、何行目かも出ます。",
        task: "memo.txt で TODO が何行目にあるか調べる",
        hint: "grep -n TODO memo.txt",
        answer: ["grep -n TODO memo.txt"],
        check: (c) => !!ranOn(c, "grep", "memo.txt", ["n"]) && /^\d+:/.test(out(c)),
      },
      {
        body: "`-r` を付けてフォルダを指定すると、中のファイルを全部探します。「この画像、どのページで使ってる？」を調べるときに便利です。",
        task: "site フォルダの中で logo.png を使っている場所を探す",
        hint: "grep -r logo.png site",
        answer: ["grep -r logo.png site"],
        check: (c) => !!ran(c, "grep", ["r"]) && out(c).includes("index.html"),
      },
      {
        body: "ファイルを名前で探すのは `find` です。`find 探し始める場所 -name \"名前\"`。`.` は今いる場所です。",
        task: "今いる場所から下にある .css ファイルを探す",
        hint: 'find . -name "*.css"',
        answer: ['find . -name "*.css"'],
        check: (c) => !!ran(c, "find") && out(c).includes("style.css") && out(c).includes("print.css"),
      },
    ],
  },
  {
    id: "pipe",
    title: "つなぐ",
    goal: "| でコマンドをつないで、ログを集計する",
    setup: () => baseShell(),
    steps: [
      {
        body: "`|`（パイプ）は、左のコマンドの結果を右のコマンドへ渡します。\n\n`wc -l` は行を数えます。つなぐと「404 が何回あったか」が分かります。",
        task: "404 の行が何行あるか数える",
        hint: "grep 404 logs/access.log | wc -l",
        answer: ["grep 404 logs/access.log | wc -l"],
        check: (c) => !!ran(c, "grep") && !!ran(c, "wc", ["l"]) && out(c).trim() === "3",
      },
      {
        body: "logs/ips.txt には、アクセスしてきた相手（IP アドレス）が1行ずつ入っています。\n\n`sort` で並べ替えてから `uniq -c` を通すと、同じ行が何回あったかを数えられます。uniq は隣り合う同じ行しかまとめないので、先に sort します。",
        task: "ips.txt の IP ごとの回数を数える",
        hint: "sort logs/ips.txt | uniq -c",
        answer: ["sort logs/ips.txt | uniq -c"],
        check: (c) => !!ran(c, "sort") && !!ran(c, "uniq", ["c"]) && out(c).includes("6 203.0.113.5"),
      },
      {
        body: "さらに `sort -rn` をつなぐと、多い順に並びます。r は逆順、n は数として比べる、です。",
        task: "IP ごとの回数を多い順に並べる",
        hint: "sort logs/ips.txt | uniq -c | sort -rn",
        answer: ["sort logs/ips.txt | uniq -c | sort -rn"],
        check: (c) => !!ran(c, "uniq", ["c"]) && (c.result?.parsed.filter((p) => p.name === "sort" && p.flags.has("r")).length ?? 0) >= 1 && out(c).trimStart().startsWith("6 "),
      },
      {
        body: "`ps aux` は、サーバーで動いているプログラム（プロセス）の一覧です。長いので grep で絞ります。開発者がよく打つ組み合わせです。",
        task: "動いているものの中から node を探す",
        hint: "ps aux | grep node",
        answer: ["ps aux | grep node"],
        check: (c) => !!ran(c, "ps") && !!ran(c, "grep") && out(c).includes("node server.js"),
      },
      {
        body: "左から2つ目の数字が PID（プロセスの番号）です。`kill 番号` で止められます。固まったプログラムを止めるときに使います。",
        task: "node server.js の PID を見て kill で止める",
        hint: "さっきの結果の 1203 が PID です。kill 1203",
        answer: ["kill 1203"],
        check: (c) => !c.sh.procs.some((p) => p.cmd.startsWith("node")),
      },
    ],
  },
  {
    id: "perm",
    title: "権限を読む",
    goal: "rwx を読んで、chmod で変える",
    setup: () => baseShell(),
    steps: [
      {
        body: "`ls -l` の左の `-rw-r--r--` が権限です。1文字目を除いて3文字ずつ、自分・グループ・その他の人の順です。\n\nr は読める、w は書ける、x は実行できる、- はできない、です。",
        task: "deploy.sh の権限を ls -l で見る",
        hint: "ls -l deploy.sh",
        answer: ["ls -l deploy.sh"],
        check: (c) => !!ranOn(c, "ls", "deploy.sh", ["l"]),
      },
      {
        body: "deploy.sh は手順を並べたファイル（スクリプト）です。`./ファイル名` で実行します。./ は「今いる場所の」という意味です。\n\nx が無いので、実行すると断られるはずです。",
        task: "./deploy.sh を実行して、断られるのを見る",
        hint: "./deploy.sh",
        answer: ["./deploy.sh"],
        check: (c) => (c.result?.err ?? "").includes("Permission denied"),
      },
      {
        body: "`chmod +x` で実行の許可（x）を足します。",
        task: "deploy.sh を実行できるようにする",
        hint: "chmod +x deploy.sh",
        answer: ["chmod +x deploy.sh"],
        check: (c) => ((c.sh.node(`${HOME}/deploy.sh`)?.mode ?? 0) & 0o100) !== 0,
      },
      {
        body: "もう一度実行してみましょう。ls -l で見ると x が付き、名前が緑になっています。",
        task: "./deploy.sh を実行する",
        hint: "./deploy.sh（↑ で呼び出すと楽）",
        answer: ["./deploy.sh"],
        check: (c) => out(c).includes("公開しました"),
      },
      {
        body: "権限は数字でも書けます。r=4・w=2・x=1 を足した数を、自分・グループ・その他の順に並べます。\n\n`644` は自分が読み書き、他は読むだけ（Web のファイルによくある形）。`600` は自分だけが読み書きでき、他は何もできません。",
        task: "secret.txt を自分だけが読み書きできるようにする",
        hint: "chmod 600 secret.txt",
        answer: ["chmod 600 secret.txt"],
        check: (c) => c.sh.node(`${HOME}/secret.txt`)?.mode === 0o600,
      },
    ],
  },
  {
    id: "trouble",
    title: "困ったとき",
    goal: "エラーを読み、止め方・抜け方を知る",
    setup: () => baseShell(),
    steps: [
      {
        body: "エラーは英語ですが、決まった言い回しが多いです。\n\n`No such file or directory` は「そんな名前は無い」。名前の打ち間違いか、いる場所の違いです。`Permission denied` は権限が無い、`command not found` はコマンド名の打ち間違いです。",
        task: "わざと cat memo.text と打って、エラーを読む",
        hint: "cat memo.text（txt ではなく text）",
        answer: ["cat memo.text"],
        check: (c) => (c.result?.err ?? "").includes("No such file or directory"),
      },
      {
        body: "使い方を忘れたら、`コマンド --help` で短い説明が出ます。",
        task: "ls --help で使い方を見る",
        hint: "ls --help",
        answer: ["ls --help"],
        check: (c) => !!ran(c, "ls", ["help"]),
      },
      {
        body: "`man コマンド` は説明書（マニュアル）です。less と同じく q で閉じます。",
        task: "man grep を開いて、q で閉じる",
        hint: "man grep を実行 → q を実行",
        answer: ["man grep", "q"],
        check: (c) => c.sh.marks.lessQuit && c.sh.history.some((h) => h.startsWith("man")),
      },
      {
        body: "`tail -f` はファイルを見張り続け、行が増えるたびに表示します。止まらないので、Ctrl+C（control キーと C）で止めます。\n\n動いたまま返ってこないコマンドは、たいてい Ctrl+C で止まります。",
        task: "tail -f logs/access.log を実行して、Ctrl+C で止める",
        hint: "tail -f logs/access.log を実行 → Ctrl+C ボタン",
        answer: ["tail -f logs/access.log", "CTRLC"],
        check: (c) => c.sh.marks.ctrlC && c.sh.history.some((h) => h.startsWith("tail -f")),
      },
      {
        body: "サーバーの設定を直すとき、vim という書き換えの道具が開くことがあります。抜け方を知らないと閉じ込められます。\n\nEsc を押してから `:q!` で、保存せずに抜けます。保存して抜けるなら `:wq` です。",
        task: "vim memo.txt で開いて、:q! で抜ける",
        hint: "vim memo.txt を実行 → :q! を実行",
        answer: ["vim memo.txt", ":q!"],
        check: (c) => c.sh.marks.vimQuit,
      },
    ],
  },
  {
    id: "server",
    title: "サーバーで役立つ",
    goal: "環境変数・容量・本物に入る前の注意",
    setup: () => baseShell(),
    steps: [
      {
        body: "本物のサーバーでは、自分が誰として入っているかが大事です。`whoami` で分かります。",
        task: "whoami で自分の名前を見る",
        hint: "whoami",
        answer: ["whoami"],
        check: (c) => !!ran(c, "whoami"),
      },
      {
        body: "`$` で始まる言葉は環境変数（設定の値）です。`$PATH` には、コマンドを探しに行く場所が : 区切りで入っています。「コマンドが見つからない」ときに開発者がまず見る場所です。",
        task: "echo で $PATH の中身を表示する",
        hint: "echo $PATH",
        answer: ["echo $PATH"],
        check: (c) => !!ran(c, "echo") && out(c).includes("/usr/bin"),
      },
      {
        body: "`which コマンド` で、そのコマンドの本体がどこにあるかが分かります。$PATH の中のどこかにあるはずです。",
        task: "ls の本体の場所を調べる",
        hint: "which ls",
        answer: ["which ls"],
        check: (c) => out(c).includes("/usr/bin/ls"),
      },
      {
        body: "「サーバーの容量がいっぱい」はよくある事故です。`du -sh フォルダ` でそのフォルダの合計を、読みやすい単位で出します。",
        task: "logs フォルダの容量を調べる",
        hint: "du -sh logs",
        answer: ["du -sh logs"],
        check: (c) => !!ranOn(c, "du", "logs", ["s", "h"]),
      },
      {
        body: "`df -h` はディスク全体の空きです。Use% が 100% に近いと、サイトが動かなくなることがあります。",
        task: "df -h でディスクの空きを見る",
        hint: "df -h",
        answer: ["df -h"],
        check: (c) => !!ran(c, "df"),
      },
      {
        body: "本物のサーバーには、自分の PC から `ssh ユーザー名@サーバーの住所` で入ります。入ったあとの操作は、ここで練習したものと同じです。\n\n`sudo コマンド` は管理者の権限で実行します。強い操作なので、打つ前に一度止まって確かめます。\n\n`rm -rf` は確認なしで中身ごと消し、戻せません。打つ前に `pwd` で今いる場所を確かめる癖をつけましょう。",
        task: "読んだら「次へ」",
        hint: "",
        answer: [],
        check: null,
      },
    ],
  },
];
