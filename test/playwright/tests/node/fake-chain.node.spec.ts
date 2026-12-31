import {
  allowanceContract,
  approveContract,
  balanceOfContract,
  type GenericProvider,
  type GenericSigner,
  supportsInterfaceContract,
  transferAndCallContract,
  underlyingContract,
  wrapContract,
} from "@zama-fhe/sdk";
import { type Address, maxUint256 } from "viem";
import { ERC1363_INTERFACE_ID } from "../../../../packages/sdk/src/contracts/erc165";
import { FakeChain } from "../../../../packages/sdk/src/test-fixtures/fake-chain";
import { expect, TOKENS, units, worldTest as test } from "../../fixtures/world";

interface Side {
  provider: GenericProvider;
  signer: GenericSigner;
  alice: Address;
  bob: Address;
  /** The cleartext confidential balances of alice and bob. */
  shielded(symbol: "USDT" | "ERC1363"): Promise<bigint[]>;
}

/** Runs the same reads and writes on one chain, and returns what the caller saw. */
async function transcript({ provider, signer, alice, bob, shielded }: Side) {
  const seen: Record<string, unknown> = {};
  const { USDT, ERC1363 } = TOKENS;
  const send = async (step: string, config: Parameters<GenericSigner["writeContract"]>[0]) => {
    try {
      const hash = await signer.writeContract(config);
      seen[step] = (await provider.waitForTransactionReceipt(hash)).status;
    } catch {
      seen[step] = "refused";
    }
  };
  const state = async (step: string, { underlying, wrapper }: typeof USDT | typeof ERC1363) => {
    seen[step] = {
      alice: await provider.readContract(balanceOfContract(underlying, alice)),
      wrapper: await provider.readContract(balanceOfContract(underlying, wrapper)),
      allowance: await provider.readContract(allowanceContract(underlying, alice, wrapper)),
    };
  };

  const supports = (token: Address, interfaceId: Address) =>
    provider.readContract(supportsInterfaceContract(token, interfaceId)).catch(() => "refused");

  seen.underlying = await provider.readContract(underlyingContract(USDT.wrapper));
  seen["ERC1363 supports ERC-1363"] = await supports(ERC1363.underlying, ERC1363_INTERFACE_ID);
  seen["ERC1363 supports 0xffffffff"] = await supports(ERC1363.underlying, "0xffffffff");
  seen["USDT supports ERC-1363"] = await supports(USDT.underlying, ERC1363_INTERFACE_ID);

  await send("wrap without allowance", wrapContract(USDT.wrapper, alice, units(1)));
  await send("approve", approveContract(USDT.underlying, USDT.wrapper, units(500)));
  await send("wrap above balance", wrapContract(USDT.wrapper, alice, units(200)));
  await send("wrap", wrapContract(USDT.wrapper, alice, units(30)));
  await state("after wrap", USDT);
  await send("approve max", approveContract(USDT.underlying, USDT.wrapper, maxUint256));
  await send("wrap to bob", wrapContract(USDT.wrapper, bob, units(20)));
  await state("after wrap to bob", USDT);
  seen["shielded USDT"] = await shielded("USDT");

  const pay = (to: Address, amount: bigint, data?: Address) =>
    transferAndCallContract(ERC1363.underlying, to, amount, data);
  await send("transferAndCall above balance", pay(ERC1363.wrapper, units(200)));
  await send("transferAndCall to another wrapper", pay(USDT.wrapper, units(1)));
  await send("transferAndCall to an account", pay(bob, units(1)));
  await send("transferAndCall", pay(ERC1363.wrapper, units(30)));
  await send("transferAndCall for bob", pay(ERC1363.wrapper, units(20), bob));
  await send(
    "transferAndCall on a plain ERC-20",
    transferAndCallContract(USDT.underlying, USDT.wrapper, units(1)),
  );
  await state("after transferAndCall", ERC1363);
  seen["shielded ERC1363"] = await shielded("ERC1363");
  return seen;
}

test(
  "the fake chain of the unit tests answers like the deployed contracts",
  { tag: ["@guard:I-FAKE-CHAIN"] },
  async ({ world }) => {
    const funds = { USDT: units(100), ERC1363: units(100) };
    const alice = await world.user("alice", funds);
    const bob = await world.user("bob");
    const fake = new FakeChain();
    fake.deployPair(TOKENS.USDT);
    fake.deployPair({ ...TOKENS.ERC1363, erc1363: true });
    for (const symbol of ["USDT", "ERC1363"] as const) {
      const { underlying, wrapper } = TOKENS[symbol];
      fake.mint(underlying, alice.address, funds[symbol]);
      // The deploy script leaves the wrapper holding what it shielded.
      const held = await alice.sdk.provider.readContract(balanceOfContract(underlying, wrapper));
      fake.mint(underlying, wrapper, held);
    }
    const accounts = { alice: alice.address, bob: bob.address };

    const real = await transcript({
      ...accounts,
      provider: alice.sdk.provider,
      signer: alice.sdk.signer!,
      shielded: async (symbol) => [
        await alice.confidentialBalance(symbol),
        await bob.confidentialBalance(symbol),
      ],
    });
    const faked = await transcript({
      ...accounts,
      provider: fake.provider,
      signer: fake.connect(alice.address),
      shielded: async (symbol) =>
        [alice, bob].map((user) => fake.balanceOf(TOKENS[symbol].wrapper, user.address)),
    });

    expect(faked).toEqual(real);
    expect(real).toMatchObject({
      "wrap without allowance": "refused",
      wrap: "success",
      transferAndCall: "success",
      "shielded USDT": [units(30), units(20)],
    });
  },
);
