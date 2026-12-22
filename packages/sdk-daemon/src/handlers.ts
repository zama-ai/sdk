import { bytesToHex } from "viem";
import { parsePreparedPermit, type BatchDecryptItem } from "@zama-fhe/sdk";
import type { handleUnaryCall } from "@grpc/grpc-js";
import type * as rpc from "./generated/zama/sdk/v1beta1/daemon.js";
import type { ContextSdk, DaemonRuntime } from "./runtime.js";
import { prepareTransaction } from "./offline.js";
import { signerChannel, storageChannel, eventChannel } from "./channels.js";
import {
  address,
  bytes,
  clearValue,
  entries,
  encryptedValue,
  input,
  json,
  unsignedInteger,
} from "./encoding.js";
import {
  cancelled,
  errorDetails,
  invalidArgument,
  reportInternal,
  serviceError,
} from "./errors.js";
import { encrypt } from "./encryption.js";
import {
  delegateDecryption,
  getDelegationExpiry,
  getDelegationStatus,
  isDelegationActive,
  revokeDelegation,
} from "./delegations.js";

function unary<Request, Response>(
  operation: (request: Request, signal: AbortSignal) => Promise<Response> | Response,
): handleUnaryCall<Request, Response> {
  return (call, callback) => {
    const controller = new AbortController();
    const cancel = () => controller.abort();
    call.once("cancelled", cancel);
    if (call.cancelled || Date.now() >= Number(call.getDeadline())) {
      controller.abort();
    }
    void (async () => {
      try {
        if (controller.signal.aborted) {
          throw cancelled();
        }
        const response = await operation(call.request, controller.signal);
        if (!call.cancelled) {
          callback(null, response);
        }
      } catch (error) {
        if (!call.cancelled) {
          callback(serviceError(error));
        }
      } finally {
        call.removeListener("cancelled", cancel);
      }
    })();
  };
}
function publicDecryptOptions(request: rpc.DecryptPublicValuesRequest, signal: AbortSignal) {
  return {
    signal,
    ...(request.timeoutMs === undefined
      ? {}
      : { timeout: unsignedInteger(request.timeoutMs, "Timeout") }),
  };
}
function batchResult(item: BatchDecryptItem): rpc.BatchItem["result"] {
  if (item.error) {
    return { $case: "error", error: errorDetails(item.error) };
  }
  try {
    return { $case: "value", value: clearValue(item.encryptedValue, item.value) };
  } catch (error) {
    // One unencodable value must not discard the other items.
    reportInternal(error);
    return { $case: "error", error: errorDetails(error) };
  }
}
export function createHandlers(
  runtime: DaemonRuntime,
  sdkVersion: string,
): rpc.DaemonServiceServer {
  const execute = <Request extends { operation?: rpc.Operation }, Response>(
    action: (sdk: ContextSdk, request: Request, signal: AbortSignal) => Promise<Response>,
    publicOperation = false,
  ): handleUnaryCall<Request, Response> =>
    unary((request, signal) =>
      runtime.execute(
        request.operation,
        signal,
        (sdk, operationSignal) => action(sdk, request, operationSignal),
        { public: publicOperation },
      ),
    );
  return {
    getInfo: unary(() => ({ sdkVersion })),
    createContext: unary(async (request: rpc.CreateContextRequest, signal) => {
      const contextId = await runtime.createContext(request);
      if (signal.aborted) {
        await runtime.closeContext(contextId);
        throw cancelled();
      }
      return { contextId };
    }),
    closeContext: unary(async (request: rpc.ContextRequest) => {
      await runtime.closeContext(request.contextId);
      return {};
    }),
    updateAccount: unary(async (request: rpc.UpdateAccountRequest, signal) => {
      await runtime.updateAccount(request, signal);
      return {};
    }),
    signerChannel: signerChannel(runtime),
    storageChannel: storageChannel(runtime),
    eventChannel: eventChannel(runtime),
    encrypt: execute(encrypt, true),
    decryptValues: execute(async (sdk, request: rpc.DecryptValuesRequest, signal) => ({
      values: entries(
        await sdk.decryption.decryptValues(request.inputs.map(input), {
          signal,
          ...(request.timeoutMs === undefined
            ? {}
            : { timeout: unsignedInteger(request.timeoutMs, "Timeout") }),
        }),
      ),
    })),
    delegatedDecryptValues: execute(async (sdk, request: rpc.DelegatedDecryptValuesRequest) => ({
      values: entries(
        await sdk.decryption.delegatedDecryptValues(
          request.inputs.map(input),
          address(request.delegatorAddress),
          request.waitForPropagation === undefined
            ? undefined
            : { waitForPropagation: request.waitForPropagation },
        ),
      ),
    })),
    decryptPublicValues: execute(
      async (sdk, request: rpc.DecryptPublicValuesRequest, signal) => ({
        values: entries(
          await sdk.decryption.decryptPublicValues(
            request.encryptedValues.map(encryptedValue),
            publicDecryptOptions(request, signal),
          ),
        ),
      }),
      true,
    ),
    decryptPublicValuesWithProof: execute(
      async (sdk, request: rpc.DecryptPublicValuesRequest, signal) => {
        const result = await sdk.decryption.decryptPublicValuesWithProof(
          request.encryptedValues.map(encryptedValue),
          publicDecryptOptions(request, signal),
        );
        return {
          values: entries(result.clearValues),
          abiEncodedClearValues: bytes(result.abiEncodedClearValues),
          decryptionProof: bytes(result.decryptionProof),
        };
      },
      true,
    ),
    delegatedBatchDecryptValues: execute(
      async (sdk, request: rpc.DelegatedBatchDecryptValuesRequest) => {
        const result = await sdk.decryption.delegatedBatchDecryptValues({
          encryptedInputs: request.inputs.map(input),
          delegatorAddress: address(request.delegatorAddress),
          ...(request.maxConcurrency === undefined
            ? {}
            : {
                maxConcurrency:
                  request.maxConcurrency === 0
                    ? Infinity
                    : unsignedInteger(request.maxConcurrency, "Maximum concurrency"),
              }),
          ...(request.waitForPropagation === undefined
            ? {}
            : { waitForPropagation: request.waitForPropagation }),
        });
        return {
          items: result.items.map((item) => ({
            encryptedValue: bytes(item.encryptedValue),
            contractAddress: bytes(item.contractAddress),
            result: batchResult(item),
          })),
        };
      },
    ),
    prepareTransaction: execute(prepareTransaction, true),
    preparePermit: unary((request: rpc.PreparePermitRequest, signal) => {
      const signer = address(request.signerAddress);
      return runtime.execute(
        request.operation,
        signal,
        async (sdk) => {
          const prepared = await sdk.offline.preparePermit({
            signer,
            contracts: request.contractAddresses.map(address),
            ...(request.delegatorAddress === undefined
              ? {}
              : { delegator: address(request.delegatorAddress) }),
            ...(request.durationDays === undefined
              ? {}
              : { durationDays: unsignedInteger(request.durationDays, "Permit duration") }),
          });
          return {
            preparedPermit: Buffer.from(json(prepared)),
            typedDataJson: json(prepared.eip712),
          };
        },
        { credentialSigner: signer },
      );
    }),
    registerPermit: unary((request: rpc.RegisterPermitRequest, signal) => {
      let payload: unknown;
      try {
        payload = JSON.parse(request.preparedPermit.toString("utf8"));
      } catch {
        throw invalidArgument("Prepared permit must contain valid JSON.");
      }
      const prepared = parsePreparedPermit(payload);
      return runtime.execute(
        request.operation,
        signal,
        async (sdk) => {
          await sdk.permits.registerPermit(prepared, bytesToHex(request.signature));
          return {};
        },
        { credentialSigner: prepared.signerAddress },
      );
    }),
    grantPermit: execute(async (sdk, request: rpc.ContractsRequest) => {
      await sdk.permits.grantPermit(request.contractAddresses.map(address));
      return {};
    }),
    grantDelegationPermit: execute(async (sdk, request: rpc.DelegationContractsRequest) => {
      await sdk.permits.grantDelegationPermit(
        address(request.delegatorAddress),
        request.contractAddresses.map(address),
      );
      return {};
    }),
    hasPermit: execute(async (sdk, request: rpc.ContractsRequest) => ({
      hasPermit: await sdk.permits.hasPermit(request.contractAddresses.map(address)),
    })),
    hasDelegationPermit: execute(async (sdk, request: rpc.DelegationContractsRequest) => ({
      hasPermit: await sdk.permits.hasDelegationPermit(
        address(request.delegatorAddress),
        request.contractAddresses.map(address),
      ),
    })),
    revokePermits: execute(async (sdk, request: rpc.RevokePermitsRequest) => {
      await sdk.permits.revokePermits(request.contracts?.addresses.map(address));
      return {};
    }),
    clearPermits: execute(async (sdk) => {
      await sdk.permits.clear();
      return {};
    }),
    warmTransportKeyPair: execute(async (sdk) => {
      await sdk.permits.warmTransportKeyPair();
      return {};
    }),
    warmTransportKeyPairScope: execute(async (sdk, request: rpc.ScopeRequest) => {
      await sdk.permits.warmTransportKeyPairScope(request.scopeId);
      return {};
    }),
    revokeTransportKeyPair: execute(async (sdk, request: rpc.ScopeRequest) => {
      await sdk.permits.revokeTransportKeyPair(request.scopeId);
      return {};
    }),
    delegateDecryption: execute(delegateDecryption, true),
    revokeDelegation: execute(revokeDelegation, true),
    isDelegationActive: execute(isDelegationActive, true),
    getDelegationExpiry: execute(getDelegationExpiry, true),
    getDelegationStatus: execute(getDelegationStatus, true),
  };
}
