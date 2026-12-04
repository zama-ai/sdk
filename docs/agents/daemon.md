# Daemon and native clients

## Where docs live

- Daemon-only pages (quickstarts, wallet and storage callbacks, events, recovery, operations, reference, concepts) live in `docs/gitbook/src/native/`.
- Shared tasks live in `docs/gitbook/src/guides/`, with Go and Rust tabs next to the Core SDK and React SDK tabs. The Configuration guide's Go and Rust tabs include the daemon connection.
- Follow `zama-developer:sdk-documentation` and [conventions](conventions.md), except the TypeScript reference template: Go and Rust reference comes from godoc and rustdoc. The skill is internal (`zama-ai/zama-marketplace`, installed by `pnpm setup:claude`); without it, `conventions.md` and this file are the rules.
- Contributor build, code generation, and test instructions belong in `CONTRIBUTING.md`.
- Daemon release notes go under a `## Daemon` topic on the Beta changelog page.
- `proto/README.md` is for contributors and client implementers, so the partner-facing rules don't apply to it.
- The supported topology (one daemon per application instance, same UID, no network listener) and storage limits (each daemon's SQLite store is locked to that daemon) are in `native/concepts/architecture.md`. Check them before changing how the daemon listens or stores data.

## Availability rules

- Add a Go or Rust tab to a code block only when that exact operation exists in the client. Never add placeholder tabs.
- Mark a TypeScript-only section or guide once, at its top, with `{% hint style="info" %}Available in the Core SDK and React SDK.{% endhint %}`. Delete the hint and add tabs when the native operation ships. Guides that are TypeScript-specific by topic, such as Next.js SSR or web extensions, don't need it.
- Never document a workaround below a missing API. If a flow needs an SDK method the clients don't expose, the section stays TypeScript-only.
- The clients don't expose `Token` or `WrappedToken`, but they do prepare offline token transactions (transfer, wrap, unwrap, set operator). When `Token` ships in the clients, add tabs to the existing token guides instead of creating native token pages.
- Keep wire internals such as "the bridge" or omitted-versus-empty map semantics out of partner-facing pages; they belong in `proto/README.md`.
- Keep shared prose language-neutral. Pair a TypeScript error class with its code, for example `DelegationExpirationTooSoonError` (`DELEGATION_EXPIRATION_TOO_SOON`).
- A tab contains code and at most one line on a language-specific difference. It uses the same inputs and produces the same result as the Core SDK tab.
- When the clients gain a new contract write or typed-data request, add it to the allowed writes and the validation table in `native/guides/attach-wallet.md`.

## Release-pinned values

- Install commands pin one version: `export ZAMA_SDK_VERSION=<version>`, then `go get …@v$ZAMA_SDK_VERSION`, `cargo add zama_sdk@=$ZAMA_SDK_VERSION`, or the image tag `:${ZAMA_SDK_VERSION}`. Keep these forms and keep them out of tables. The client and the daemon image must match exactly.
- `scripts/release/prepare-lockstep.mjs` rewrites the pinned version only in the files it lists: the `export ZAMA_SDK_VERSION=` line on doc pages, and the `go get` or `cargo add` line in the client READMEs. A new file that pins the version must be added to that list.
- Release images are built by the reusable `.github/workflows/daemon-image-build.yml` on `main`, which signs their provenance. `zama-ai/sdk-internal` calls it, scans the image with Trivy (risk acceptances live there), and copies it to `ghcr.io/zama-ai/sdk/sdk-daemon`; don't add a `.trivyignore` or a scan step to this repository. Details are in `CONTRIBUTING.md`. Image verification commands (`gh attestation verify`, cosign, `ZAMA_SDK_DAEMON_DIGEST`) appear only on the deployment page; other pages link to its "Verify and pin the image" section.

## Experimental status

Call the daemon and its clients experimental, independent of the release channel. `v1beta1` is only the wire protocol name. Show the experimental hint only on the overview, the two quickstarts, the "Go & Rust overview" page (`native/README.md`), the compatibility reference, and the deployment page.
