import { describe, expect, it } from "vitest";
import { Shell } from "../src/shell/shell";

const plain = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, "");

function sh() {
  return new Shell({
    "/home/you/memo.txt": "りんご\nTODO: 牛乳\nみかん\n",
    "/home/you/site/index.html": "<h1>hi</h1>\n<img src=logo.png>\n",
    "/home/you/site/css/style.css": "body{}\n",
    "/home/you/site/css/print.css": "@media print{}\n",
    "/home/you/.bashrc": "export A=1\n",
    "/home/you/logs/access.log": "1.1.1.1 200\n2.2.2.2 404\n1.1.1.1 404\n3.3.3.3 200\n",
    "/home/you/run.sh": { content: "#!/bin/bash\necho hello\n", mode: 0o644 },
  });
}

describe("移動と一覧", () => {
  it("pwd・cd・..・~", () => {
    const s = sh();
    expect(s.run("pwd").out).toBe("/home/you\n");
    s.run("cd site/css");
    expect(s.pwd()).toBe("/home/you/site/css");
    s.run("cd ../..");
    expect(s.pwd()).toBe("/home/you");
    s.run("cd /var/log");
    s.run("cd ~");
    expect(s.pwd()).toBe("/home/you");
    s.run("cd /tmp");
    s.run("cd");
    expect(s.pwd()).toBe("/home/you");
    expect(s.prompt()).toBe("you@server:~$");
  });
  it("cd のエラー", () => {
    const s = sh();
    expect(s.run("cd nope").err).toBe("bash: cd: nope: No such file or directory\n");
    expect(s.run("cd memo.txt").err).toBe("bash: cd: memo.txt: Not a directory\n");
  });
  it("ls と ls -a と ls -l", () => {
    const s = sh();
    expect(plain(s.run("ls").out)).toBe("logs  memo.txt  run.sh  site\n");
    expect(plain(s.run("ls -a").out)).toContain(".bashrc");
    const l = plain(s.run("ls -la site").out);
    expect(l).toMatch(/^total \d+\n/);
    expect(l).toMatch(/drwxr-xr-x 2 you you 4096 \w{3} +\d+ \d\d:\d\d css/);
    expect(s.run("ls nope").err).toBe("ls: cannot access 'nope': No such file or directory\n");
  });
  it("知らないコマンド", () => {
    expect(sh().run("sl").err).toBe("bash: sl: command not found\n");
  });
});

describe("見る", () => {
  it("cat・head・tail", () => {
    const s = sh();
    expect(s.run("cat memo.txt").out).toBe("りんご\nTODO: 牛乳\nみかん\n");
    expect(s.run("head -n 1 memo.txt").out).toBe("りんご\n");
    expect(s.run("head -1 memo.txt").out).toBe("りんご\n");
    expect(s.run("tail -n 1 memo.txt").out).toBe("みかん\n");
    expect(s.run("cat site").err).toBe("cat: site: Is a directory\n");
    expect(s.run("tail -f logs/access.log").mode).toEqual({ kind: "follow" });
    expect(s.run("less memo.txt").mode).toEqual({ kind: "less" });
  });
});

describe("作る・消す・写す", () => {
  it("mkdir・touch・rm", () => {
    const s = sh();
    expect(s.run("mkdir a/b").err).toBe("mkdir: cannot create directory 'a/b': No such file or directory\n");
    s.run("mkdir -p a/b");
    expect(s.node("a/b")?.kind).toBe("dir");
    s.run("touch a/b/x.txt");
    expect(s.read("a/b/x.txt")).toBe("");
    expect(s.run("rm a").err).toBe("rm: cannot remove 'a': Is a directory\n");
    s.run("rm -r a");
    expect(s.node("a")).toBeUndefined();
    expect(s.run("rm -rf /").err).toContain("dangerous");
  });
  it("cp・mv", () => {
    const s = sh();
    s.run("mkdir backup");
    s.run("cp memo.txt backup/");
    expect(s.read("backup/memo.txt")).toBe(s.read("memo.txt"));
    expect(s.run("cp site site2").err).toBe("cp: -r not specified; omitting directory 'site'\n");
    s.run("cp -r site site2");
    expect(s.read("site2/css/style.css")).toBe("body{}\n");
    s.run("mv memo.txt notes.txt");
    expect(s.node("memo.txt")).toBeUndefined();
    expect(s.read("notes.txt")).toContain("りんご");
  });
  it("ワイルドカード", () => {
    const s = sh();
    expect(s.run("ls site/css/*.css").out).toBe("site/css/print.css  site/css/style.css\n");
    s.run("mkdir b && cp site/css/*.css b");
    expect(Object.keys((s.node("b") as { children: object }).children).sort()).toEqual(["print.css", "style.css"]);
  });
});

describe("書く・探す・つなぐ", () => {
  it("> と >>", () => {
    const s = sh();
    s.run('echo "一行目" > t.txt');
    s.run("echo 二行目 >> t.txt");
    expect(s.read("t.txt")).toBe("一行目\n二行目\n");
    s.run("echo 上書き > t.txt");
    expect(s.read("t.txt")).toBe("上書き\n");
  });
  it("grep", () => {
    const s = sh();
    expect(s.run("grep 404 logs/access.log").out).toBe("2.2.2.2 404\n1.1.1.1 404\n");
    expect(s.run("grep -n todo -i memo.txt").out).toBe("2:TODO: 牛乳\n");
    expect(s.run("grep -c 200 logs/access.log").out).toBe("2\n");
    expect(s.run("grep -r logo site").out).toBe("site/index.html:<img src=logo.png>\n");
    expect(s.run("grep -r logo").out).toBe("site/index.html:<img src=logo.png>\n");
  });
  it("find", () => {
    const s = sh();
    expect(s.run('find . -name "*.css"').out).toBe("./site/css/print.css\n./site/css/style.css\n");
    expect(s.run("find site -type d").out).toBe("site\nsite/css\n");
  });
  it("パイプ", () => {
    const s = sh();
    expect(s.run("grep 404 logs/access.log | wc -l").out).toBe("2\n");
    expect(s.run("cut").err).toContain("command not found");
    expect(s.run("cat logs/access.log | sort | uniq -c | sort -r").out.split("\n")[0]).toBe("      1 3.3.3.3 200");
    expect(s.run("ps aux | grep node").out).toContain("node server.js");
  });
});

describe("権限と実行", () => {
  it("chmod と ./", () => {
    const s = sh();
    expect(s.run("./run.sh").err).toBe("bash: ./run.sh: Permission denied\n");
    s.run("chmod +x run.sh");
    expect(s.run("./run.sh").out).toBe("hello\n");
    s.run("chmod 600 memo.txt");
    expect(plain(s.run("ls -l memo.txt").out)).toMatch(/^-rw------- /);
    s.run("chmod 000 memo.txt");
    expect(s.run("cat memo.txt").err).toBe("cat: memo.txt: Permission denied\n");
  });
});

describe("そのほか", () => {
  it("環境変数", () => {
    const s = sh();
    expect(s.run("echo $HOME").out).toBe("/home/you\n");
    expect(s.run("echo '$HOME'").out).toBe("$HOME\n");
    s.run("export NAME=taro");
    expect(s.run('echo "hi $NAME"').out).toBe("hi taro\n");
  });
  it("history と && と ;", () => {
    const s = sh();
    s.run("cd nope && pwd");
    expect(s.run("cd site ; pwd").out).toBe("/home/you/site\n");
    expect(s.run("history").out).toContain("3  history");
  });
  it("Tab 補完", () => {
    const s = sh();
    expect(s.complete("cat me").line).toBe("cat memo.txt ");
    expect(s.complete("cd si").line).toBe("cd site/");
    expect(s.complete("cat site/css/").candidates).toEqual(["print.css", "style.css"]);
    expect(s.complete("hist").line).toBe("history ");
  });
  it("引用符の閉じ忘れ", () => {
    expect(sh().run('echo "abc').err).toContain('閉じる " がありません');
  });
  it("snapshot と restore", () => {
    const s = sh();
    const snap = s.snapshot();
    s.run("rm memo.txt");
    s.run("cd site");
    s.restore(snap);
    expect(s.read("memo.txt")).toBeDefined();
    expect(s.pwd()).toBe("/home/you");
  });
  it("kill", () => {
    const s = sh();
    s.run("kill 1203");
    expect(s.run("ps aux | grep node").out).not.toContain("server.js");
    expect(s.run("kill 845").err).toContain("Operation not permitted");
  });
});
