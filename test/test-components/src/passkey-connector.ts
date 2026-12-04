/**
 * Passkey smart-account connector for E2E tests. The connected account is a
 * `TestAccountWebAuthn` owned by a browser passkey; its transactions are UserOperations that the
 * burner key submits and pays for.
 */
import { type CreateConnectorFn, createConnector } from "wagmi";
import {
  type Address,
  type Chain,
  type Hex,
  RpcRequestError,
  createWalletClient,
  custom,
  fromHex,
  getAddress,
  http,
} from "viem";
import { createWebAuthnCredential, toWebAuthnAccount } from "viem/account-abstraction";
import { privateKeyToAccount } from "viem/accounts";
import { getHttpRpcClient, hexToBigInt } from "viem/utils";
import { type TestSmartAccount, sendTestUserOperation, toTestSmartAccount } from "./smart-account";
import {
  BURNER_PK_KEY,
  PASSKEY_CREDENTIAL_KEY as CREDENTIAL_KEY,
  PASSKEY_MODE_KEY,
} from "./storage-keys";

interface PasskeyConnectorOptions {
  /** Address of the deployed `TestAccountFactory`. */
  factory: Address;
  rpcUrls?: Record<number, string>;
}

async function loadCredential() {
  const stored = localStorage.getItem(CREDENTIAL_KEY);
  if (stored) {
    return JSON.parse(stored) as { id: string; publicKey: Hex };
  }
  const { id, publicKey } = await createWebAuthnCredential({ name: "Zama SDK test account" });
  localStorage.setItem(CREDENTIAL_KEY, JSON.stringify({ id, publicKey }));
  return { id, publicKey };
}

export function passkey(options: PasskeyConnectorOptions) {
  type Config = Parameters<CreateConnectorFn>[0];

  return createConnector((config: Config) => {
    let account: Promise<TestSmartAccount> | undefined;

    const chain = (): Chain => config.chains[0];
    const rpcUrl = () => options.rpcUrls?.[chain().id] ?? chain().rpcUrls.default.http[0]!;
    const payer = () => {
      const pk = localStorage.getItem(BURNER_PK_KEY);
      if (!pk) {
        throw new Error(`No payer private key found in localStorage at key: ${BURNER_PK_KEY}`);
      }
      return createWalletClient({
        chain: chain(),
        account: privateKeyToAccount(pk as Hex),
        transport: http(rpcUrl()),
      });
    };

    // Shared promise, so concurrent first calls create one passkey, not two.
    function getAccount(): Promise<TestSmartAccount> {
      account ??= loadCredential()
        .then((credential) =>
          toTestSmartAccount({
            client: payer(),
            factory: options.factory,
            owner: toWebAuthnAccount({ credential }),
          }),
        )
        .catch((error: unknown) => {
          account = undefined;
          throw error;
        });
      return account;
    }

    async function request({ method, params }: { method: string; params?: unknown[] }) {
      switch (method) {
        case "eth_accounts":
          return [(await getAccount()).address];

        case "eth_sendTransaction": {
          const [tx] = params as [{ to: Address; data?: Hex; value?: Hex }];
          return sendTestUserOperation({
            account: await getAccount(),
            payer: payer(),
            calls: [{ to: tx.to, data: tx.data, value: tx.value ? hexToBigInt(tx.value) : 0n }],
          });
        }

        case "personal_sign":
          return (await getAccount()).signMessage({ message: { raw: (params as [Hex])[0] } });

        case "eth_signTypedData_v4": {
          const { types, ...typedData } = JSON.parse((params as [string, string])[1]);
          const { EIP712Domain: _, ...rest } = types;
          return (await getAccount()).signTypedData({ ...typedData, types: rest });
        }

        default: {
          const body = { method, params };
          const { error, result } = await getHttpRpcClient(rpcUrl()).request({ body });
          if (error) {
            throw new RpcRequestError({ body, error, url: rpcUrl() });
          }
          return result;
        }
      }
    }

    return {
      id: "passkeyWallet",
      name: "Passkey Wallet",
      type: "passkeyWallet",
      async connect() {
        const accounts = [getAddress((await getAccount()).address)];
        return { accounts, chainId: chain().id } as never;
      },
      async disconnect() {},
      async getAccounts() {
        return [getAddress((await getAccount()).address)];
      },
      async getChainId() {
        return chain().id;
      },
      async getProvider() {
        return custom({ request })({ retryCount: 0 });
      },
      async isAuthorized() {
        return Boolean(
          localStorage.getItem(PASSKEY_MODE_KEY) && localStorage.getItem(CREDENTIAL_KEY),
        );
      },
      async switchChain({ chainId }: { chainId: number }) {
        const target = config.chains.find((c) => c.id === chainId);
        if (!target) {
          throw new Error(`Chain ${chainId} not configured`);
        }
        return target;
      },
      onAccountsChanged() {},
      onChainChanged(id: string) {
        config.emitter.emit("change", { chainId: fromHex(id as Hex, "number") });
      },
      onDisconnect() {
        config.emitter.emit("disconnect");
      },
    };
  });
}
