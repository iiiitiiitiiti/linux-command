/**
 * スマホの日本語キーボードで入りやすい文字を、シェルで通じる半角に直す。
 * iPhone は -- を — に、' " を曲がった引用符に自動で変えることがあり、自動修正を切っても止まらない。
 */
export function normalizeInput(raw: string): string {
  let s = raw
    .replace(/[！-～]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/　/g, " ")
    .replace(/[“”„‟]/g, '"')
    .replace(/[‘’‚‛]/g, "'")
    .replace(/[—–]/g, "--")
    .replace(/¥/g, "\\");
  // 単語の頭の「ー」「〜」は - と ~ のつもり（日本語の中の長音はそのまま）
  s = s.replace(/(^|\s)ー(?=[A-Za-z0-9-])/g, "$1-").replace(/(^|\s)〜(?=\/|\s|$)/g, "$1~");
  return s;
}
