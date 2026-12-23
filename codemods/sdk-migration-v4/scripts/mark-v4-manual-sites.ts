import type { Codemod, Edit, GetSelector, SgNode } from "codemod:ast-grep";
import type Tsx from "codemod:ast-grep/langs/tsx";

// Idempotently annotate v3 -> v4 call sites that require a semantic decision
// (return-shape changes, silent behavioral changes, or removed registry APIs)
// with a `// TODO(zama-v4): ...` comment right above the enclosing statement.

const MARKER = "TODO(zama-v4)";
const NO_CIPHERTEXT_CODE = "NO_CIPHERTEXT";

interface SiteRule {
  symbols: readonly string[];
  message: string;
}

const SITE_RULES: readonly SiteRule[] = [
  {
    symbols: [
      "decryptPublicValues",
      "useDecryptPublicValues",
      "decryptPublicValuesMutationOptions",
    ],
    message:
      "decryptPublicValues now returns Record<EncryptedValue, ClearValue> directly. If you need decryptionProof or abiEncodedClearValues, switch to decryptPublicValuesWithProof / useDecryptPublicValuesWithProof. The proof option was removed.",
  },
  {
    symbols: [
      "batchDecryptBalancesAs",
      "useBatchDecryptBalancesAs",
      "batchDecryptBalancesAsMutationOptions",
    ],
    message:
      "batchDecryptBalancesAs now returns { results, errors } instead of a Map (onError removed) and no longer rejects when a token fails. Check errors instead of catch/isError.",
  },
  {
    symbols: ["batchBalancesOf", "useConfidentialBalances", "confidentialBalancesQueryOptions"],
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
    symbols: [
      "getConfidentialToken",
      "getUnderlyingToken",
      "getConfidentialTokenAddress",
      "getTokenAddress",
    ],
    message:
      "getConfidentialToken / getUnderlyingToken return Address | null directly, and replace getConfidentialTokenAddress / getTokenAddress, which returned [isValid, Address]. Remove tuple destructuring, isValid checks and property access.",
  },
  {
    symbols: ["NoCiphertextError", "NoCiphertext", NO_CIPHERTEXT_CODE],
    message:
      "NoCiphertextError was removed in v4. Replace with RelayerRequestFailedError / ZamaErrorCode.RelayerRequestFailed and check statusCode === 400 so you do not match every relayer failure.",
  },
  {
    symbols: ["wrapperDiscoveryQueryOptions"],
    message:
      "wrapperDiscoveryQueryOptions now takes a ZamaSDK instance instead of WrappersRegistry. Pass erc20Address and registryAddress; without either the query stays disabled.",
  },
  {
    symbols: ["getConfidentialTokenAddressContract", "readConfidentialTokenAddressContract"],
    message:
      "decodes only an upgraded registry, as an Address (the zero address when not registered) instead of [isValid, Address]. Use WrappersRegistry.getConfidentialToken to support both registry versions.",
  },
  {
    symbols: ["getTokenAddressContract", "readTokenAddressContract"],
    message:
      "removed in v4. Use WrappersRegistry.getUnderlyingToken, which returns Address | null instead of [isValid, Address].",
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
      "readTokenPairsContract",
      "readTokenPairsLengthContract",
      "readTokenPairsSliceContract",
      "readTokenPairContract",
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

const STATEMENT_PARENTS = new Set([
  "program",
  "statement_block",
  "class_body",
  "switch_body",
  "switch_case",
  "switch_default",
]);

function isStatement(node: SgNode<Tsx>): boolean {
  const parent = node.parent();
  if (!parent || !STATEMENT_PARENTS.has(String(parent.kind()))) {
    return false;
  }
  // The `X` of `case X:` is a child of the case, but not a statement.
  return parent.field("value")?.id() !== node.id();
}

function hasMarkerAbove(lines: string[], line: number): boolean {
  for (let i = line - 1; i >= 0; i--) {
    if (lines[i].includes(MARKER)) {
      return true;
    }
    if (!lines[i].trim().startsWith("//")) {
      return false;
    }
  }
  return false;
}

export const getSelector: GetSelector<Tsx> = () => ({ rule: { kind: "import_statement" } });

const codemod: Codemod<Tsx> = async (root) => {
  const rootNode = root.root();

  const imports = rootNode.findAll({ rule: { kind: "import_statement" } });
  if (!imports.some((imp) => imp.field("source")?.text().includes("@zama-fhe/"))) {
    return null;
  }

  const candidates = [
    ...[
      "identifier",
      "property_identifier",
      "shorthand_property_identifier_pattern",
      "type_identifier",
    ].flatMap((kind) => rootNode.findAll({ rule: { kind } })),
    ...rootNode.findAll({ rule: { kind: "string_fragment", regex: `^${NO_CIPHERTEXT_CODE}$` } }),
  ];

  const messagesByStatement = new Map<number, { stmt: SgNode<Tsx>; messages: Set<string> }>();
  for (const candidate of candidates) {
    const message = SYMBOL_TO_MESSAGE.get(candidate.text());
    if (!message) {
      continue;
    }
    const stmt = [candidate, ...candidate.ancestors()].find(isStatement);
    // The usages of an aliased import do not carry the symbol's name, so mark the import itself.
    const isAliasedImport = Boolean(candidate.parent()?.field("alias"));
    if (!stmt || (String(stmt.kind()) === "import_statement" && !isAliasedImport)) {
      continue;
    }
    const entry = messagesByStatement.get(stmt.id()) ?? { stmt, messages: new Set<string>() };
    entry.messages.add(message);
    messagesByStatement.set(stmt.id(), entry);
  }

  const lines = rootNode.text().split("\n");
  const edits: Edit[] = [];
  for (const { stmt, messages } of messagesByStatement.values()) {
    // `index` counts bytes, so only `line` is safe to use on the source string.
    const { index, line } = stmt.range().start;
    if (hasMarkerAbove(lines, line)) {
      continue;
    }
    const indent = /^[ \t]*/.exec(lines[line])?.[0] ?? "";
    const comments = [...messages].map((message) => `// ${MARKER}: ${message}\n${indent}`).join("");
    // Insert instead of replacing the statement: commitEdits silently drops overlapping edits,
    // which would lose the marker of a statement nested in this one.
    edits.push({ startPos: index, endPos: index, insertedText: comments });
  }

  return edits.length > 0 ? rootNode.commitEdits(edits) : null;
};

export default codemod;
