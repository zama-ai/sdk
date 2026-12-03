// Passkey smart-account connector. The connected account is a `TestAccountWebAuthn` owned by a
// browser passkey; its transactions are UserOperations that the browser wallet submits to the
// EntryPoint and pays for, so the passkey account never needs ETH.
import { createConnector, ProviderNotFoundError } from "wagmi";
import {
  type Address,
  type Chain,
  type EIP1193Provider,
  type Hex,
  RpcRequestError,
  createPublicClient,
  createWalletClient,
  custom,
  getAddress,
  http,
} from "viem";
import { createWebAuthnCredential, toWebAuthnAccount } from "viem/account-abstraction";
import { getHttpRpcClient, hexToBigInt } from "viem/utils";
import { type TestSmartAccount, sendTestUserOperation, toTestSmartAccount } from "./smart-account";

export const PASSKEY_CONNECTOR_ID = "passkeyAccount";
const CREDENTIAL_KEY = "passkeyAccount.credential";

async function loadCredential() {
  const stored = localStorage.getItem(CREDENTIAL_KEY);
  if (stored) {
    return JSON.parse(stored) as { id: string; publicKey: Hex };
  }
  const { id, publicKey } = await createWebAuthnCredential({ name: "Zama SDK example" });
  localStorage.setItem(CREDENTIAL_KEY, JSON.stringify({ id, publicKey }));
  return { id, publicKey };
}

export function passkey(options: { chain: Chain; factory: Address }) {
  const { chain, factory } = options;
  const rpcUrl = chain.rpcUrls.default.http[0];

  return createConnector((config) => {
    let account: Promise<TestSmartAccount> | undefined;

    async function payer() {
      const { ethereum } = window as { ethereum?: EIP1193Provider };
      if (!ethereum) throw new ProviderNotFoundError();
      const transport = custom(ethereum);
      const wallet = createWalletClient({ chain, transport });
      const [address] = await wallet.requestAddresses();
      if ((await wallet.getChainId()) !== chain.id) {
        await wallet.switchChain({ id: chain.id });
      }
      return createWalletClient({ chain, account: address, transport });
    }

    // Shared promise, so concurrent first calls create one passkey, not two.
    function getAccount(): Promise<TestSmartAccount> {
      account ??= loadCredential()
        .then((credential) =>
          toTestSmartAccount({
            client: createPublicClient({ chain, transport: http(rpcUrl) }),
            factory,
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
            payer: await payer(),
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
          const { error, result } = await getHttpRpcClient(rpcUrl).request({ body });
          if (error) {
            throw new RpcRequestError({ body, error, url: rpcUrl });
          }
          return result;
        }
      }
    }

    return {
      id: PASSKEY_CONNECTOR_ID,
      name: "Passkey account",
      type: PASSKEY_CONNECTOR_ID,
      async connect({ isReconnecting } = {}) {
        // Resolve the paying wallet and its chain switch first, so a missing wallet or a rejected
        // switch fails before a passkey is created.
        if (!isReconnecting) await payer();
        const accounts = [getAddress((await getAccount()).address)];
        await config.storage?.removeItem(`${PASSKEY_CONNECTOR_ID}.disconnected`);
        return { accounts, chainId: chain.id } as never;
      },
      async disconnect() {
        await config.storage?.setItem(`${PASSKEY_CONNECTOR_ID}.disconnected`, true);
      },
      async getAccounts() {
        return [getAddress((await getAccount()).address)];
      },
      async getChainId() {
        return chain.id;
      },
      async getProvider() {
        return custom({ request })({ retryCount: 0 });
      },
      async isAuthorized() {
        return (
          Boolean(localStorage.getItem(CREDENTIAL_KEY)) &&
          !(await config.storage?.getItem(`${PASSKEY_CONNECTOR_ID}.disconnected`))
        );
      },
      async switchChain({ chainId }) {
        if (chainId !== chain.id) {
          throw new Error(`The passkey account is only available on ${chain.name}`);
        }
        return chain;
      },
      onAccountsChanged() {},
      onChainChanged() {},
      onDisconnect() {
        config.emitter.emit("disconnect");
      },
    };
  });
}
