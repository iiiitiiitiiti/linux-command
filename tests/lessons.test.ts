import { describe, expect, it } from "vitest";
import { LESSONS, type Action, type Lesson } from "../src/data/lessons";
import { Terminal } from "../src/shell/terminal";
import { tryStep } from "../src/data/drive";
import { normalizeInput } from "../src/shell/normalize";

function passes(t: Terminal, lesson: Lesson, i: number, actions: Action[]): boolean {
  return tryStep(t, lesson, i, actions);
}

/** i 番目のステップの手前まで模範解答で進める */
function upTo(lesson: Lesson, i: number): Terminal {
  const t = new Terminal(lesson.setup());
  for (let k = 0; k < i; k++) passes(t, lesson, k, lesson.steps[k].answer);
  return t;
}

describe("全ステップが模範解答で合格する", () => {
  for (const lesson of LESSONS) {
    it(lesson.title, () => {
      const t = new Terminal(lesson.setup());
      lesson.steps.forEach((step, i) => {
        if (step.check === null) return;
        expect(passes(t, lesson, i, step.answer), `${lesson.title} ステップ${i + 1}: ${step.task}`).toBe(true);
      });
    });
  }
});

const L = (id: string) => LESSONS.find((l) => l.id === id)!;

describe("別解も合格する", () => {
  const cases: [string, number, Action[]][] = [
    ["where", 3, ["cd ~"]],
    ["where", 3, ["cd /home/you"]],
    ["where", 5, ["cd ~"]],
    ["look", 1, ["ls -la"]],
    ["look", 1, ["ls -al"]],
    ["look", 1, ["ls -l -a"]],
    ["look", 2, ["ls -la"]],
    ["look", 3, ["head -3 logs/access.log"]],
    ["look", 3, ["head -n3 ./logs/access.log"]],
    ["look", 0, ["cat ./memo.txt"]],
    ["make", 0, ["mkdir ~/backup"]],
    ["make", 4, ["rm -rf work"]],
    ["copy", 0, ["cp memo.txt backup/memo.txt"]],
    ["copy", 0, ["cp memo.txt backup"]],
    ["write", 1, ["echo 牛乳を買う > todo.txt"]],
    ["search", 0, ["grep '404' logs/access.log"]],
    ["search", 1, ["grep error -i logs/app.log"]],
    ["search", 4, ['find site -name "*.css"']],
    ["pipe", 0, ["cat logs/access.log | grep 404 | wc -l"]],
    ["pipe", 2, ["sort logs/ips.txt | uniq -c | sort -n -r"]],
    ["perm", 2, ["chmod 755 deploy.sh"]],
    ["perm", 2, ["chmod u+x deploy.sh"]],
  ];
  for (const [id, i, actions] of cases) {
    it(`${L(id).title} ${i + 1}: ${actions.join(" / ")}`, () => {
      expect(passes(upTo(L(id), i), L(id), i, actions)).toBe(true);
    });
  }
});

describe("ありがちな誤答は不合格", () => {
  const cases: [string, number, Action[]][] = [
    ["where", 2, ["cd sites"]],
    ["keys", 0, ["cat memo.txt"]],
    ["keys", 2, ["ls", "ls"]],
    ["look", 1, ["ls"]],
    ["look", 3, ["head logs/access.log"]],
    ["look", 5, ["less logs/access.log"]],
    ["make", 3, ["rm memo.txt"]],
    ["make", 4, ["rm work"]],
    ["copy", 1, ["cp site site-old"]],
    ["copy", 4, ["ls site/css"]],
    ["write", 2, ['echo "卵を買う" > todo.txt']],
    ["pipe", 1, ["uniq -c logs/ips.txt"]],
    ["perm", 4, ["chmod 644 secret.txt"]],
    ["trouble", 3, ["tail -f logs/access.log"]],
    ["trouble", 4, ["vim memo.txt", "q"]],
  ];
  for (const [id, i, actions] of cases) {
    it(`${L(id).title} ${i + 1}: ${actions.join(" / ")}`, () => {
      expect(passes(upTo(L(id), i), L(id), i, actions)).toBe(false);
    });
  }
});

describe("スマホの入力を直す", () => {
  it("全角・曲がった引用符・ダッシュ・長音", () => {
    expect(normalizeInput("ｌｓ　－ｌ")).toBe("ls -l");
    expect(normalizeInput("echo “こんにちは”")).toBe('echo "こんにちは"');
    expect(normalizeInput("grep ‘404’ a")).toBe("grep '404' a");
    expect(normalizeInput("ls —help")).toBe("ls --help");
    expect(normalizeInput("ls ーl")).toBe("ls -l");
    expect(normalizeInput('echo "ラーメン"')).toBe('echo "ラーメン"');
    expect(normalizeInput("cd 〜")).toBe("cd ~");
  });
});
