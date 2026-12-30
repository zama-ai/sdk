---
title: Authentication
description: How to authenticate with the relayer using a backend proxy or a direct API key, from TypeScript, Go, or Rust.
---

# Authentication

The Zama-hosted **mainnet** relayer, which serves the `mainnet` (Ethereum), `polygon` and `bsc` presets, requires an API key on every request. The **Sepolia testnet** relayer is open: it needs no key, so on testnet you can leave `auth` unset and skip this guide. This page covers the two strategies for the mainnet relayer (or any keyed endpoint): proxying through your backend (recommended for browser apps) and passing the key directly (suitable for server-side apps).

{% hint style="info" %}
Building on Sepolia testnet? You don't need an API key — the `sepolia` preset works out of the box. API keys apply only to the Zama-hosted **mainnet** relayer; see [Relayer API keys](relayer-api-keys.md) to apply for one (or self-host instead).
{% endhint %}

## Steps

### 1. Understand the two options

| Strategy           | Use when                                       | API key location                                   |
| ------------------ | ---------------------------------------------- | -------------------------------------------------- |
| **Backend proxy**  | Browser apps, dApps                            | Server-side only — never sent to the client        |
| **Direct API key** | Node.js scripts, backend services, prototyping | Passed in the `auth` field of the transport config |

Browser apps should always use a proxy. Embedding the API key in client-side code exposes it to anyone inspecting network traffic or your bundle.

Server-side apps (Node.js scripts, backend services) can safely use a direct API key since the code runs in a trusted environment where secrets are not exposed to end users.

### 2. Set up a backend proxy

Create an endpoint that forwards relayer requests and injects the API key. Store your credentials in environment variables:

```bash
RELAYER_API_KEY=your-api-key
```

Here is a minimal Express proxy:

```ts
import express from "express";
import { mainnet, sepolia } from "@zama-fhe/sdk/chains";

const app = express();
app.use(express.json());

// Map chain IDs to their network config
const Configs: Record<number, typeof mainnet> = { [mainnet.id]: mainnet, [sepolia.id]: sepolia };

app.use("/api/relayer/:chainId", async (req, res) => {
  const config = Configs[Number(req.params.chainId)];
  if (!config) {
    res.status(400).send("Unsupported chain");
    return;
  }

  // A path like `//evil.com` resolves to another host, which would receive the API key.
  const url = URL.parse(req.url, config.relayerUrl);
  if (!url || url.origin !== new URL(config.relayerUrl).origin || url.username || url.password) {
    res.status(400).send("Invalid path");
    return;
  }

  const body = ["GET", "HEAD"].includes(req.method) ? undefined : JSON.stringify(req.body);

  // Forward the SDK's x-zama-sdk-* usage headers.
  const telemetryHeaders = Object.fromEntries(
    Object.entries(req.headers).filter(
      (entry): entry is [string, string] =>
        entry[0].startsWith("x-zama-sdk-") && typeof entry[1] === "string",
    ),
  );

  try {
    const response = await fetch(url, {
      method: req.method,
      headers: {
        ...telemetryHeaders,
        "content-type": "application/json",
        "x-api-key": process.env.RELAYER_API_KEY!,
      },
      body,
      redirect: "error",
      // @ts-expect-error: required by the relayer
      duplex: "half",
    });

    res.status(response.status).send(await response.text());
  } catch {
    res.status(502).send("Relayer unreachable");
  }
});

app.listen(3001);
```

The proxy adds the `x-api-key` header to every forwarded request. Your frontend never sees the key.

You can adapt this pattern to any server framework (Fastify, Hono, Next.js API routes, etc.). The key requirements are:

- Forward the HTTP method, path, and body to the upstream relayer URL
- Reject any URL whose origin differs from `config.relayerUrl`, and don't follow redirects: either can send `x-api-key` to another host
- Inject the `x-api-key` header before forwarding
- Forward the `x-zama-sdk-*` request headers so [SDK usage telemetry](./telemetry.md) still reaches the relayer. If your proxy cannot pass custom headers through, set `telemetry: "query"` in the SDK config and forward the request URL's query string instead
- Return the upstream response status and body to the client

In production, also allowlist the relayer routes and rate limit the endpoint.

### 3. Configure the SDK to use your proxy

Point the `relayerUrl` at your backend endpoint instead of the relayer directly:

```ts
import { createConfig } from "@zama-fhe/sdk/viem";
import { ZamaSDK } from "@zama-fhe/sdk";
import { web } from "@zama-fhe/sdk/web";
import { mainnet, sepolia, type FheChain } from "@zama-fhe/sdk/chains";

const myMainnet = {
  ...mainnet,
  relayerUrl: "https://your-app.com/api/relayer/1",
  network: "https://mainnet.infura.io/v3/YOUR_KEY",
} as const satisfies FheChain;

const mySepolia = {
  ...sepolia,
  relayerUrl: "https://your-app.com/api/relayer/11155111",
  network: "https://sepolia.infura.io/v3/YOUR_KEY",
} as const satisfies FheChain;

const config = createConfig({
  chains: [myMainnet, mySepolia],
  publicClient,
  walletClient,
  storage,
  relayers: { [myMainnet.id]: web(), [mySepolia.id]: web() },
});

const sdk = new ZamaSDK(config);
```

No `auth` field is needed on the client side — the proxy handles authentication transparently. The SDK sends requests to your proxy URL, and your proxy appends the API key before forwarding to the relayer.

### 4. (Alternative) Use a direct API key for server-side apps

When the SDK runs in a trusted environment (Node.js script, backend service), you can pass the API key directly on the chain definition:

{% tabs %}
{% tab title="Core SDK" %}

```ts
import { sepolia, type FheChain } from "@zama-fhe/sdk/chains";

const mySepolia = {
  ...sepolia,
  network: "https://sepolia.infura.io/v3/YOUR_KEY",
  auth: { __type: "ApiKeyHeader" as const, value: process.env.RELAYER_API_KEY! },
} as const satisfies FheChain;
```

Then pass `mySepolia` to `createConfig` — the `auth` field is picked up automatically by the relayer. See the [Node.js backend guide](./node-js-backend.md) for a complete example.

{% endtab %}
{% tab title="Go" %}

```go
config := zama.NewSDKConfig(11155111, "https://sepolia.infura.io/v3/YOUR_KEY")
config.Auth = zama.APIKeyHeader{Value: os.Getenv("RELAYER_API_KEY")}
```

Pass `config` to `client.CreateContext`; see [Configuration](./configuration.md#4-create-the-config).

{% endtab %}
{% tab title="Rust" %}

```rust
let chain = ChainConfig::new(11_155_111, "https://sepolia.infura.io/v3/YOUR_KEY")
    .with_auth(RelayerAuth::api_key(env::var("RELAYER_API_KEY")?));
let config = SdkConfig::from_chains(11_155_111, vec![chain]);
```

Pass `config` to `client.sdk(config)`; see [Configuration](./configuration.md#4-create-the-config).

{% endtab %}
{% endtabs %}

The `auth` field supports multiple methods depending on how your relayer is configured.

### 5. Auth methods reference

The `auth` field accepts two formats. **Which one to use depends on where your relayer lives** — the transport has to match what your relayer (or the auth layer in front of it) expects.

| Method         | How it's sent                   | Use it when                                                                                                              |
| -------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `ApiKeyHeader` | `x-api-key: key` header         | **Zama-hosted relayer** — required; it only accepts the key in the `x-api-key` header. Also the default for most setups. |
| `BearerToken`  | `Authorization: Bearer <token>` | **Self-hosted relayer** — only if your own auth layer expects a bearer token.                                            |

{% hint style="warning" %}
Against the **Zama-hosted relayer**, only `ApiKeyHeader` works — requests without the `x-api-key` header are rejected. `BearerToken` is for self-hosted relayers or proxied setups where you control the auth layer.
{% endhint %}

{% tabs %}
{% tab title="Core SDK" %}

```ts
// Zama-hosted relayer — API key in the x-api-key header (required)
auth: { __type: "ApiKeyHeader", value: "your-api-key" }

// Behind your own proxy — a credential for your proxy, in the header it reads
auth: { __type: "ApiKeyHeader", header: "x-proxy-key", value: "your-proxy-credential" }

// Self-hosted relayer — only if your auth layer expects a bearer token
auth: { __type: "BearerToken", token: "your-token" }
```

{% endtab %}
{% tab title="Go" %}

```go
// Zama-hosted relayer -- API key in the x-api-key header (required)
config.Auth = zama.APIKeyHeader{Value: "your-api-key"}

// Behind your own proxy -- a credential for your proxy, in the header it reads
header := "x-proxy-key"
config.Auth = zama.APIKeyHeader{Value: "your-proxy-credential", Header: &header}

// Self-hosted relayer -- only if your auth layer expects a bearer token
config.Auth = zama.BearerToken{Token: "your-token"}
```

{% endtab %}
{% tab title="Rust" %}

```rust
// Zama-hosted relayer -- API key in the x-api-key header (required)
let auth = RelayerAuth::api_key("your-api-key");

// Behind your own proxy -- a credential for your proxy, in the header it reads
let auth = RelayerAuth::ApiKeyHeader {
    value: "your-proxy-credential".into(),
    header: Some("x-proxy-key".into()),
};

// Self-hosted relayer -- only if your auth layer expects a bearer token
let auth = RelayerAuth::BearerToken { token: "your-token".into() };
```

{% endtab %}
{% endtabs %}

`ApiKeyHeader` takes an optional `header` name (the default is `x-api-key`). Behind your own proxy, set it to the header your proxy reads to authenticate the SDK; the proxy then adds the real `x-api-key` upstream, so the Zama API key stays server-side.

When a browser relayer is routed through your own proxy, enforce CSRF protection
at the proxy/application boundary (for example, with same-site cookies and your
framework's CSRF middleware). The `web()` transport does not manage CSRF tokens.

## Next steps

- [Configuration](./configuration.md) — full relayer, signer, and storage setup
- [Shield Tokens](./shield-tokens.md) — start converting public tokens to confidential form
- [web() transport reference](../reference/sdk/RelayerWeb.md) — browser-side FHE transport options
- [RelayerNode reference](../reference/sdk/RelayerNode.md) — `node()` transport factory
