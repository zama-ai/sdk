import { type Hex, hashTypedData } from "viem";
import type { WebAuthnAccount } from "viem/account-abstraction";
import { P256, PublicKey, Signature, WebAuthnP256 } from "ox";

/** A viem WebAuthn owner backed by a raw P-256 key, producing the assertion a browser passkey would. */
export function softwarePasskey(privateKey: Hex = P256.randomPrivateKey()): WebAuthnAccount {
  return {
    id: "software-passkey",
    publicKey: PublicKey.toHex(P256.getPublicKey({ privateKey }), { includePrefix: false }),
    type: "webAuthn",
    async sign({ hash }) {
      const { metadata, payload } = WebAuthnP256.getSignPayload({
        challenge: hash,
        origin: "http://localhost",
        rpId: "localhost",
      });
      const signature = P256.sign({ payload, privateKey, hash: true });
      return { signature: Signature.toHex(signature), webauthn: metadata, raw: {} as never };
    },
    async signMessage() {
      throw new Error("not used");
    },
    async signTypedData(typedData) {
      return this.sign({ hash: hashTypedData(typedData) });
    },
  };
}
