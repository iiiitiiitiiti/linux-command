export type FileNode = { kind: "file"; content: string; mode: number; mtime: number };
export type DirNode = { kind: "dir"; children: Record<string, Node>; mode: number; mtime: number };
export type Node = FileNode | DirNode;

/** パス → 中身。中身が null ならフォルダ。mode を変えたいときは { content, mode } で渡す */
export type FsSpec = Record<string, string | null | { content: string | null; mode: number }>;

export const FIXED_TIME = new Date(2026, 11, 1, 9, 30).getTime();

export function newDir(mtime = FIXED_TIME): DirNode {
  return { kind: "dir", children: {}, mode: 0o755, mtime };
}

export function buildFs(spec: FsSpec): DirNode {
  const root = newDir();
  for (const [path, value] of Object.entries(spec)) {
    const v = value !== null && typeof value === "object" ? value : { content: value, mode: undefined };
    const parts = splitPath(path);
    let dir = root;
    for (let i = 0; i < parts.length - 1; i++) {
      const name = parts[i];
      const next = dir.children[name];
      if (next && next.kind === "dir") dir = next;
      else {
        const d = newDir();
        dir.children[name] = d;
        dir = d;
      }
    }
    const last = parts[parts.length - 1];
    if (v.content === null) {
      const existing = dir.children[last];
      if (!existing || existing.kind !== "dir") dir.children[last] = newDir();
      if (v.mode !== undefined) dir.children[last].mode = v.mode;
    } else {
      dir.children[last] = { kind: "file", content: v.content, mode: v.mode ?? 0o644, mtime: FIXED_TIME };
    }
  }
  return root;
}

export function splitPath(path: string): string[] {
  return path.split("/").filter((p) => p !== "");
}

/** 絶対パスを . と .. を解いた部品の配列にする */
export function normalize(abs: string): string[] {
  const out: string[] = [];
  for (const p of splitPath(abs)) {
    if (p === ".") continue;
    if (p === "..") out.pop();
    else out.push(p);
  }
  return out;
}

export function joinPath(parts: string[]): string {
  return "/" + parts.join("/");
}

export function getNode(root: DirNode, parts: string[]): Node | undefined {
  let node: Node = root;
  for (const p of parts) {
    if (node.kind !== "dir") return undefined;
    const next: Node | undefined = node.children[p];
    if (!next) return undefined;
    node = next;
  }
  return node;
}

export function cloneNode<T extends Node>(node: T): T {
  return structuredClone(node);
}

export function sizeOf(node: Node): number {
  if (node.kind === "file") return new TextEncoder().encode(node.content).length;
  return Object.values(node.children).reduce((sum, c) => sum + sizeOf(c), 0);
}

export function modeString(node: Node): string {
  const bits = node.mode;
  const rwx = (n: number) => (n & 4 ? "r" : "-") + (n & 2 ? "w" : "-") + (n & 1 ? "x" : "-");
  return (node.kind === "dir" ? "d" : "-") + rwx((bits >> 6) & 7) + rwx((bits >> 3) & 7) + rwx(bits & 7);
}
