import type { Codemod, Edit, GetSelector, SgNode } from "codemod:ast-grep";
import type Tsx from "codemod:ast-grep/langs/tsx";

// Handles the v4 `tokenAddress` removal on:
// - `useWrapperDiscovery({ tokenAddress, erc20Address })` -> `useWrapperDiscovery({ erc20Address })`
// - `useWrapperDiscoverySuspense({ tokenAddress, erc20Address })` -> `useWrapperDiscoverySuspense({ erc20Address })`
// - `wrapperDiscoveryQueryOptions(reg, { tokenAddress })` -> `wrapperDiscoveryQueryOptions(reg, { erc20Address: tokenAddress })`
//
// When `erc20Address` is ALREADY present in the object literal, `tokenAddress` is removed
// (it was a v3 cache-scoping confidential token address, NOT the ERC-20).
// Only when `erc20Address` is absent is `tokenAddress` renamed to `erc20Address`.

const TARGET_CALLEES = new Set([
  "useWrapperDiscovery",
  "useWrapperDiscoverySuspense",
  "wrapperDiscoveryQueryOptions",
]);

function getPropKeyName(prop: SgNode<Tsx>): string | null {
  const kind = String(prop.kind());
  if (kind === "shorthand_property_identifier") {
    return prop.text();
  }
  if (kind === "pair") {
    return prop.field("key")?.text() ?? null;
  }
  return null;
}

export const getSelector: GetSelector<Tsx> = () => ({ rule: { kind: "call_expression" } });

const codemod: Codemod<Tsx> = async (root) => {
  const rootNode = root.root();
  const edits: Edit[] = [];

  for (const call of rootNode.findAll({ rule: { kind: "call_expression" } })) {
    const fn = call.field("function");
    if (!fn || !TARGET_CALLEES.has(fn.text())) {
      continue;
    }

    const args = call.field("arguments");
    if (!args) {
      continue;
    }

    for (const arg of args.children()) {
      if (String(arg.kind()) !== "object") {
        continue;
      }

      const props = arg.children().filter((c) => {
        const k = String(c.kind());
        return k === "pair" || k === "shorthand_property_identifier" || k === "spread_element";
      });

      const tokenAddrProp = props.find((p) => getPropKeyName(p) === "tokenAddress");
      if (!tokenAddrProp) {
        continue;
      }

      const hasErc20 = props.some((p) => getPropKeyName(p) === "erc20Address");

      if (hasErc20) {
        // Remove the `tokenAddress` property cleanly by rebuilding the object literal.
        const kept = props.filter((p) => p !== tokenAddrProp).map((p) => p.text());
        edits.push(arg.replace(`{ ${kept.join(", ")} }`));
      } else if (String(tokenAddrProp.kind()) === "shorthand_property_identifier") {
        edits.push(tokenAddrProp.replace("erc20Address: tokenAddress"));
      } else {
        const val = tokenAddrProp.field("value")?.text();
        if (val) {
          edits.push(tokenAddrProp.replace(`erc20Address: ${val}`));
        }
      }
    }
  }

  return edits.length > 0 ? rootNode.commitEdits(edits) : null;
};

export default codemod;
