import type { Codemod, Edit, GetSelector, SgNode } from "codemod:ast-grep";
import type Tsx from "codemod:ast-grep/langs/tsx";

// Idempotently annotate v3 -> v4 call sites that require a semantic decision
// (return-shape changes, silent behavioral changes, or removed registry APIs)
// with a `// TODO(zama-v4): ...` comment right above the enclosing statement.
//
// Only runs on files that import from `@zama-fhe/`.

const MARKER = "TODO(zama-v4)";

interface SiteRule {
  symbols: readonly string[];
  message: string;
}

const SITE_RULES: readonly SiteRule[] = [
  {
    symbols: ["decryptPublicValues", "useDecryptPublicValues"],
    message:
      "decryptPublicValues now returns Record<EncryptedValue, ClearValue> directly. If you need decryptionProof or abiEncodedClearValues, switch to decryptPublicValuesWithProof / useDecryptPublicValuesWithProof.",
  },
  {
    symbols: ["batchDecryptBalancesAs", "useBatchDecryptBalancesAs"],
    message:
      "batchDecryptBalancesAs now returns { results, errors } instead of a Map (onError removed) and resolves even when every token fails. Check errors instead of catch/isError.",
  },
  {
    symbols: ["batchBalancesOf", "useConfidentialBalances"],
    message:
      "batch balance decryption no longer rejects when every token fails. Check errors in addition to catch/isError.",
  },
  {
    symbols: [
      "useConfidentialTokenAddress",
      "useTokenAddress",
      "confidentialTokenAddressQueryOptions",
      "tokenAddressQueryOptions",
    ],
    message:
      "returns Address | null directly instead of [isValid, Address]. Remove tuple destructuring and isValid checks.",
  },
  {
    symbols: ["getConfidentialToken", "getUnderlyingToken"],
    message:
      "returns Address | null directly instead of { ..., isValid } | null. Remove isValid checks and property access.",
  },
  {
    symbols: ["NoCiphertextError", "NoCiphertext"],
    message:
      "NoCiphertextError was removed in v4. Replace with RelayerRequestFailedError / ZamaErrorCode.RelayerRequestFailed and check statusCode === 400 so you do not match every relayer failure.",
  },
  {
    symbols: ["wrapperDiscoveryQueryOptions"],
    message:
      "wrapperDiscoveryQueryOptions now takes a ZamaSDK instance instead of WrappersRegistry.",
  },
  {
    symbols: [
      "DefaultRegistryAddresses",
      "useTokenPairsRegistry",
      "useTokenPair",
      "useTokenPairsLength",
      "useTokenPairsSlice",
      "tokenPairsQueryOptions",
      "tokenPairQueryOptions",
      "tokenPairsLengthQueryOptions",
      "tokenPairsSliceQueryOptions",
      "getTokenPairs",
      "getTokenPair",
      "getTokenPairsLength",
      "getTokenPairsSlice",
      "getTokenPairsContract",
      "getTokenPairsLengthContract",
      "getTokenPairsSliceContract",
      "getTokenPairContract",
      "getTokenAddressContract",
    ],
    message:
      "removed in v4. Migrate to WrappersRegistry.listPairs / useListPairs / listPairsQueryOptions (or chain preset registryAddress for DefaultRegistryAddresses).",
  },
];

const SYMBOL_TO_MESSAGE = new Map<string, string>();
for (const rule of SITE_RULES) {
  for (const sym of rule.symbols) {
    SYMBOL_TO_MESSAGE.set(sym, rule.message);
  }
}

const STATEMENT_KINDS = new Set([
  "expression_statement",
  "lexical_declaration",
  "variable_declaration",
  "return_statement",
  "if_statement",
  "export_statement",
]);

function findEnclosingStatement(node: SgNode<Tsx>): SgNode<Tsx> | null {
  let cur: SgNode<Tsx> | null = node;
  while (cur) {
    if (STATEMENT_KINDS.has(String(cur.kind()))) {
      return cur;
    }
    cur = cur.parent();
  }
  return null;
}

function getLineIndent(source: string, index: number): string {
  const lineStart = source.lastIndexOf("\n", index - 1) + 1;
  const prefix = source.slice(lineStart, index);
  const match = /^([ \t]*)/.exec(prefix);
  return match ? match[1] : "";
}

function hasMarkerAbove(source: string, stmtStartIndex: number): boolean {
  const lineStart = source.lastIndexOf("\n", stmtStartIndex - 1) + 1;
  if (lineStart === 0) {
    return false;
  }
  // Check up to 3 lines immediately preceding the statement for an existing marker.
  let pos = lineStart - 1;
  for (let i = 0; i < 3 && pos >= 0; i++) {
    const prevStart = source.lastIndexOf("\n", pos - 1) + 1;
    const prevLine = source.slice(prevStart, pos);
    if (prevLine.includes(MARKER)) {
      return true;
    }
    if (prevLine.trim() !== "" && !prevLine.trim().startsWith("//")) {
      break;
    }
    pos = prevStart - 1;
  }
  return false;
}

export const getSelector: GetSelector<Tsx> = () => ({ rule: { kind: "import_statement" } });

const codemod: Codemod<Tsx> = async (root) => {
  const rootNode = root.root();

  // Only annotate files that actually import from `@zama-fhe/`.
  const hasZamaImport = rootNode.findAll({ rule: { kind: "import_statement" } }).some((imp) => {
    const src = imp.field("source")?.text() ?? "";
    return src.includes("@zama-fhe/");
  });
  if (!hasZamaImport) {
    return null;
  }

  const source = rootNode.text();
  const importRanges = rootNode
    .findAll({ rule: { kind: "import_statement" } })
    .map((n) => [n.range().start.index, n.range().end.index] as const);

  // Deduplicate by statement start index -> set of messages.
  const stmtMessages = new Map<number, { stmt: SgNode<Tsx>; messages: Set<string> }>();

  const candidates = [
    ...rootNode.findAll({ rule: { kind: "identifier" } }),
    ...rootNode.findAll({ rule: { kind: "property_identifier" } }),
  ];

  for (const id of candidates) {
    const message = SYMBOL_TO_MESSAGE.get(id.text());
    if (!message) {
      continue;
    }
    const idx = id.range().start.index;
    if (importRanges.some(([a, b]) => idx >= a && idx < b)) {
      continue;
    }
    const stmt = findEnclosingStatement(id);
    if (!stmt) {
      continue;
    }
    const stmtStart = stmt.range().start.index;
    if (hasMarkerAbove(source, stmtStart)) {
      continue;
    }
    const entry = stmtMessages.get(stmtStart) ?? { stmt, messages: new Set<string>() };
    entry.messages.add(message);
    stmtMessages.set(stmtStart, entry);
  }

  if (stmtMessages.size === 0) {
    return null;
  }

  const edits: Edit[] = [];
  for (const [stmtStart, { stmt, messages }] of stmtMessages) {
    const indent = getLineIndent(source, stmtStart);
    const commentBlock = [...messages].map((msg) => `// ${MARKER}: ${msg}`).join(`\n${indent}`);
    edits.push(stmt.replace(`${commentBlock}\n${indent}${stmt.text()}`));
  }

  return rootNode.commitEdits(edits);
};

export default codemod;
