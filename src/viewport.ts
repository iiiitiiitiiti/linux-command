/**
 * 見えている範囲（キーボードを除いた部分）の高さを CSS 変数 --vvh に入れる。
 * iPhone はキーボードが出ても画面全体の高さを変えないので、visualViewport から取る。
 * キーボードが出ているあいだは html に data-kb を付ける。
 */
export function trackViewport(): void {
  const root = document.documentElement;
  const vv = window.visualViewport;

  const apply = () => {
    const height = vv ? vv.height : window.innerHeight;
    const top = vv ? Math.max(0, vv.offsetTop) : 0;
    root.style.setProperty("--vvh", `${Math.round(height)}px`);
    root.style.setProperty("--vvtop", `${Math.round(top)}px`);
    const a = document.activeElement;
    const typing = a instanceof HTMLInputElement || a instanceof HTMLTextAreaElement;
    root.toggleAttribute("data-kb", typing && window.innerHeight - height > 120);
  };
  const applySoon = () => {
    apply();
    for (const ms of [100, 300, 700]) window.setTimeout(apply, ms);
  };

  vv?.addEventListener("resize", apply);
  vv?.addEventListener("scroll", apply);
  window.addEventListener("resize", apply);
  document.addEventListener("focusin", applySoon);
  document.addEventListener("focusout", applySoon);
  apply();
}
