import { test, expect } from "./fixtures";

// Exercises the relayer proxy through Playwright's request context, which bypasses the
// page-level abort of /api/relayer/** and hits the app server directly. Nothing reaches a
// real relayer: rejected cases stop at the proxy, and mainnet's upstream is unreachable.
test.describe("relayer proxy", () => {
  test(
    "lists the networks the server can serve",
    { tag: ["@story:S-APP-3"] },
    async ({ request }) => {
      const { enabled } = (await (await request.get("/api/networks")).json()) as {
        enabled: string[];
      };
      expect(enabled).toContain("sepolia"); // SEPOLIA_RELAYER_URL set in playwright.config.ts
      expect(enabled).toContain("hoodi"); // cleartext: no relayer needed
      expect(enabled).toContain("mainnet"); // MAINNET_RELAYER_URL set in playwright.config.ts
      expect(enabled).not.toContain("polygon"); // POLYGON_RELAYER_URL unset
    },
  );

  test(
    "rejects a network without a configured relayer",
    { tag: ["@story:S-APP-3"] },
    async ({ request }) => {
      const res = await request.post("/api/relayer/polygon/v2/keyurl");
      expect(res.status()).toBe(404);
    },
  );

  test("rejects an unknown network", { tag: ["@story:S-APP-3"] }, async ({ request }) => {
    const res = await request.post("/api/relayer/nope/v2/keyurl");
    expect(res.status()).toBe(404);
  });

  test(
    "rejects a relayer route the SDK does not use",
    { tag: ["@story:S-APP-3"] },
    async ({ request }) => {
      const res = await request.post("/api/relayer/sepolia/admin");
      expect(res.status()).toBe(404);
    },
  );

  // Mainnet's upstream in playwright.config.ts is unreachable, so an allowed route is
  // forwarded and comes back 503, while a rejected one never leaves the proxy (404).
  test(
    "forwards the job polling path of an async relayer call",
    { tag: ["@story:S-APP-3"] },
    async ({ request }) => {
      const poll = await request.get(
        "/api/relayer/mainnet/v2/user-decrypt/ae7748df-dcb1-41f8-83f6-ac828841dc43",
      );
      expect(poll.status()).toBe(503);
      const nested = await request.get("/api/relayer/mainnet/v2/user-decrypt/x/y");
      expect(nested.status()).toBe(404);
    },
  );

  test(
    "rejects requests from a foreign origin",
    { tag: ["@story:S-APP-3"] },
    async ({ request }) => {
      const res = await request.post("/api/relayer/sepolia/v2/keyurl", {
        headers: { origin: "https://evil.example" },
      });
      expect(res.status()).toBe(403);
    },
  );

  // Behind a reverse proxy, the server sees its own address while the browser sends the
  // public host, which the proxy passes on as X-Forwarded-Host.
  test(
    "accepts a request whose origin is the forwarded host",
    { tag: ["@story:S-APP-3"] },
    async ({ request }) => {
      const res = await request.post("/api/relayer/mainnet/v2/keyurl", {
        headers: { origin: "https://app.example", "x-forwarded-host": "app.example" },
      });
      expect(res.status()).toBe(503);
    },
  );

  // From the browser, so the Origin header is the one the page's referrer policy produces
  // (`no-referrer` turns it into "null" for form posts, not for fetch). Mainnet's upstream is
  // unreachable: passing the check gives 503, failing it 403.
  test(
    "accepts a same-origin POST from the page",
    { tag: ["@story:S-APP-3"] },
    async ({ page, baseURL }) => {
      await page.unroute("**/api/relayer/**");
      await page.goto("/");
      const [sent, status] = await Promise.all([
        page.waitForRequest("**/api/relayer/mainnet/v2/keyurl"),
        page.evaluate(() =>
          fetch("/api/relayer/mainnet/v2/keyurl", { method: "POST" }).then((res) => res.status),
        ),
      ]);
      expect((await sent.allHeaders()).origin).toBe(baseURL);
      expect(status).toBe(503);
    },
  );
});
