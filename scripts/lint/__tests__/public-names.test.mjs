import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const reports = ["sdk", "react-sdk"].flatMap((pkg) => {
  const dir = join("packages", pkg, "etc");
  return readdirSync(resolve(root, dir))
    .filter((file) => file.endsWith(".api.md"))
    .map((file) => join(dir, file));
});

// The public glossary: "encrypted value", decryptValues / decryptPublicValues, TransportKeyPair,
// "FHE encryption key". Names that mirror an on-chain term end in "Decryption" and pass.
const LEGACY = /\w*(?:[uU]serDecrypt(?!ion)|[pP]ublicDecrypt(?!ion)|[kK]eypair|getPublicKey)\w*/g;
const EXPORTED_HANDLE =
  /^export (?:declare )?(?:abstract )?(?:function|const|class|interface|type|enum) (\w*[hH]andle\w*)/gm;
// api-extractor writes each re-export on its own line as `export { Name }` or `export { local as Name }`.
const REEXPORTED_HANDLE = /^export \{ (?:\w+ as )?(\w*[hH]andle\w*) \}$/gm;
const ALLOWED = new Set([
  // Field of the stored permit format.
  "keypairPublicKey",
  // Builder for the ACL's isHandleDelegatedForUserDecryption.
  "isHandleDelegatedContract",
]);

describe.each(reports)("%s", (report) => {
  const source = readFileSync(resolve(root, report), "utf8");

  it("has no legacy public names", () => {
    const names = [
      ...(source.match(LEGACY) ?? []),
      ...Array.from(source.matchAll(EXPORTED_HANDLE), ([, name]) => name),
      ...Array.from(source.matchAll(REEXPORTED_HANDLE), ([, name]) => name),
    ];
    expect([...new Set(names)].filter((name) => !ALLOWED.has(name))).toEqual([]);
  });
});
