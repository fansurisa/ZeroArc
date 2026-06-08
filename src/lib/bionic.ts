type HastNode = {
  type: string;
  tagName?: string;
  value?: string;
  children?: HastNode[];
  properties?: Record<string, unknown>;
};

function splitBionic(text: string): HastNode[] {
  const result: HastNode[] = [];
  for (const token of text.split(/(\s+)/)) {
    if (!token || /^\s+$/.test(token) || token.length <= 1) {
      result.push({ type: "text", value: token });
    } else {
      const mid = Math.ceil(token.length / 2);
      result.push({
        type: "element",
        tagName: "b",
        properties: {},
        children: [{ type: "text", value: token.slice(0, mid) }],
      });
      if (mid < token.length) {
        result.push({ type: "text", value: token.slice(mid) });
      }
    }
  }
  return result;
}

function walk(node: HastNode, inCode: boolean): void {
  if (!node.children) return;
  const skip = inCode || node.tagName === "code" || node.tagName === "pre";
  const next: HastNode[] = [];
  for (const child of node.children) {
    if (!skip && child.type === "text" && child.value) {
      next.push(...splitBionic(child.value));
    } else {
      walk(child, skip);
      next.push(child);
    }
  }
  node.children = next;
}

export function rehypeBionic() {
  return (tree: HastNode) => walk(tree, false);
}
