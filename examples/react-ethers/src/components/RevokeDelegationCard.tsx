"use client";

import { useActionState } from "react";
import { getAddress } from "ethers";
import { useRevokeDelegation } from "@zama-fhe/react-sdk";
import { WILDCARD_CONTRACT, type Address, type TokenWrapperPairWithMetadata } from "@zama-fhe/sdk";
import { SEPOLIA_EXPLORER_URL } from "@/lib/config";

interface RevokeDelegationCardProps {
  token: TokenWrapperPairWithMetadata;
  disabled?: boolean;
}

export function RevokeDelegationCard({ token, disabled = false }: RevokeDelegationCardProps) {
  const revokeToken = useRevokeDelegation(token.confidentialTokenAddress);
  const revokeAll = useRevokeDelegation(WILDCARD_CONTRACT);

  const [state, submitRevoke, isPending] = useActionState<
    { error: string } | { data: NonNullable<typeof revokeToken.data> } | null,
    FormData
  >(async (_, formData) => {
    const delegateAddress = formData.get("delegateAddress") as string;
    const revoke = formData.has("allContracts") ? revokeAll : revokeToken;
    try {
      const data = await revoke.mutateAsync({
        delegateAddress: getAddress(delegateAddress) as Address,
      });
      return { data };
    } catch (e) {
      const error = e instanceof Error ? e : new Error(String(e));
      return { error: error.message };
    }
  }, null);

  return (
    <section className="card" aria-labelledby="revoke-access-title">
      <h2 className="card-title" id="revoke-access-title">
        Revoke Decryption Access
      </h2>
      <form action={submitRevoke}>
        <label className="sr-only" htmlFor="revoke-delegate-address">
          Delegate address
        </label>
        <input
          id="revoke-delegate-address"
          name="delegateAddress"
          className="input card-gap"
          type="text"
          pattern="0x[a-fA-F0-9]{40}"
          title="0x followed by 40 hexadecimal characters."
          required
          placeholder="Delegate address (0x…)"
        />
        <label className="checkbox-label card-gap">
          <input name="allContracts" type="checkbox" />
          The grant for all confidential contracts
        </label>
        <p className="token-meta card-gap">
          Grants are separate: a delegate with a grant for all contracts keeps access until you
          revoke that one too.
        </p>
        <button type="submit" className="btn btn-primary btn-full" disabled={disabled || isPending}>
          {isPending ? "Revoking…" : "Revoke Access"}
        </button>
      </form>
      {state && "error" in state && (
        <div className="alert alert-error card-status" role="alert">
          {state.error}
        </div>
      )}
      {state && "data" in state && state.data.txHash && (
        <output className="alert alert-success card-status">
          Access revoked!{" "}
          <a
            href={`${SEPOLIA_EXPLORER_URL}/tx/${state.data.txHash}`}
            target="_blank"
            rel="noreferrer"
          >
            {state.data.txHash.slice(0, 10)}…
          </a>
        </output>
      )}
    </section>
  );
}
