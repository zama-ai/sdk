import type { Codemod, Edit, GetSelector, SgNode } from "codemod:ast-grep";
import type Tsx from "codemod:ast-grep/langs/tsx";

const TARGET_CALLEES = new Set([
  "useWrapperDiscovery",
  "useWrapperDiscoverySuspense",
  "wrapperDiscoveryQueryOptions",
]);

function isTokenAddressProp(node: SgNode<Tsx>): boolean {
  switch (String(node.kind())) {
    case "shorthand_property_identifier":
      return node.text() === "tokenAddress";
    case "pair":
      return /^["']?tokenAddress["']?$/.test(node.field("key")?.text() ?? "");
    default:
      return false;
  }
}

export const getSelector: GetSelector<Tsx> = () => ({ rule: { kind: "call_expression" } });

const codemod: Codemod<Tsx> = async (root) => {
  const rootNode = root.root();
  const edits: Edit[] = [];

  for (const call of rootNode.findAll({ rule: { kind: "call_expression" } })) {
    if (!TARGET_CALLEES.has(call.field("function")?.text() ?? "")) {
      continue;
    }
    for (const arg of call.field("arguments")?.children() ?? []) {
      if (String(arg.kind()) !== "object") {
        continue;
      }
      const children = arg.children();
      const index = children.findIndex(isTokenAddressProp);
      if (index === -1) {
        continue;
      }
      // In v3 this was the confidential token and only scoped the cache key, so renaming it to
      // `erc20Address` would look up the wrong token.
      edits.push(children[index].replace(""));
      const isComma = (node: SgNode<Tsx>) => node.text() === ",";
      const comma =
        children.slice(index + 1).find(isComma) ?? children.slice(0, index).findLast(isComma);
      if (comma) {
        edits.push(comma.replace(""));
      }
    }
  }

  return edits.length > 0 ? rootNode.commitEdits(edits) : null;
};

export default codemod;
