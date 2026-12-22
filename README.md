<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/gitbook/.gitbook/assets/SDK-header-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/gitbook/.gitbook/assets/SDK-header-light.png">
  <img width=500 alt="Zama SDK" src="docs/gitbook/.gitbook/assets/SDK-header-light.png">
</picture>
</p>

<hr/>

<p align="center">
  <a href="https://docs.zama.org/protocol"> 📒 Documentation</a> | <a href="https://community.zama.org"> 💛 Community support</a> | <a href="https://github.com/zama-ai/awesome-zama"> 📚 FHE resources by Zama</a>
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@zama-fhe/sdk">
    <img src="https://img.shields.io/npm/v/%40zama-fhe%2Fsdk?label=latest%20release&style=flat-square" alt="Latest release"></a>
  <a href="https://www.npmjs.com/package/@zama-fhe/sdk">
    <img src="https://img.shields.io/npm/last-update/%40zama-fhe%2Fsdk/latest?style=flat-square" alt="Latest release last updated"></a>
  <a href="https://github.com/zama-ai/sdk/blob/main/LICENSE">
    <img src="https://img.shields.io/badge/License-BSD--3--Clause--Clear-%23ffb243?style=flat-square" alt="License"></a>
  <a href="https://github.com/zama-ai/bounty-program">
    <img src="https://img.shields.io/badge/Contribute-Zama%20Bounty%20Program-%23ffd208?style=flat-square" alt="Zama Bounty Program"></a>
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@zama-fhe/sdk">
    <img src="https://img.shields.io/npm/v/%40zama-fhe%2Fsdk/beta?label=dev%20release&style=flat-square" alt="Dev release"></a>
  <a href="https://www.npmjs.com/package/@zama-fhe/sdk">
    <img src="https://img.shields.io/npm/last-update/%40zama-fhe%2Fsdk/beta?style=flat-square" alt="Dev release last updated"></a>
  <a href="https://github.com/zama-ai/sdk/actions/workflows/ci.yml">
    <img src="https://img.shields.io/github/actions/workflow/status/zama-ai/sdk/ci.yml?style=flat-square&label=CI" alt="CI"></a>
  <a href="https://github.com/zama-ai/sdk/actions/workflows/playwright.yml">
    <img src="https://img.shields.io/github/actions/workflow/status/zama-ai/sdk/playwright.yml?style=flat-square&label=e2e%20tests" alt="E2E tests"></a>
</p>

## About

### What is Zama SDK?

**Zama SDK** is a suite of TypeScript libraries for building privacy-preserving dApps on EVM-compatible blockchains powered by the _Zama Protocol_. It provides everything you need to interact with confidential smart contracts using [Fully Homomorphic Encryption (FHE)](https://docs.zama.org/protocol/protocol/overview) — from encrypting inputs and decrypting results to managing access control — all from familiar TypeScript and React environments.

Zama SDK is designed for developers who want to integrate confidential operations into their applications without learning cryptography:

- **End-to-end encryption:** Transaction data and on-chain state remain encrypted at all times.
- **Framework-agnostic core:** Works with viem, ethers, or any EVM library.
- **React-ready:** First-class React hooks powered by `@tanstack/react-query`.

> **Migrating from the Relayer SDK?** This is the new default SDK for the Zama Protocol. The legacy [`@zama-fhe/relayer-sdk`](https://github.com/zama-ai/relayer-sdk) is still available for reference.

### Table of contents

- [About](#about)
  - [What is Zama SDK?](#what-is-zama-sdk)
  - [Table of contents](#table-of-contents)
  - [Packages](#packages)
  - [Main features](#main-features)
- [Working with Zama SDK](#working-with-zama-sdk)
  - [Install](#install)
  - [Development](#development)
  - [Claude Code Setup](#claude-code-setup)
  - [Contributing](#contributing)
  - [License](#license)
- [Resources](#resources)
- [Support](#support)

### Packages

| Package                                        | Description                                                                                            |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| [`@zama-fhe/sdk`](./packages/sdk/)             | Core SDK — confidential contract operations, FHE relayer, contract call builders, viem/ethers adapters |
| [`@zama-fhe/react-sdk`](./packages/react-sdk/) | React hooks wrapping the core SDK via `@tanstack/react-query`, with wagmi sub-path                     |

### Main features

- **TypeScript-first:** Fully typed APIs with tree-shakeable ESM builds for minimal bundle size.
- **Privacy by design:** Encrypt inputs, decrypt outputs, and manage access control for confidential smart contracts.
- **Multi-library support:** Adapters for both viem and ethers, so you can use whichever EVM library your project already depends on.
- **React hooks:** Dedicated React package with hooks for encrypting, decrypting, reencrypting, and querying confidential state — all backed by `@tanstack/react-query` for caching and suspense.
- **Workers:** Offload heavy FHE operations to workers in Web and Node.js environments for non-blocking performance.
- **Wagmi integration:** Drop-in wagmi connector support for seamless wallet and provider management in React apps.

<p align="right">
  <a href="#about" > ↑ Back to top </a>
</p>

## Working with Zama SDK

### Install

```bash
# Core SDK (vanilla TypeScript)
pnpm add @zama-fhe/sdk
# or: npm install @zama-fhe/sdk / yarn add @zama-fhe/sdk

# React hooks
pnpm add @zama-fhe/react-sdk @tanstack/react-query
# or: npm install @zama-fhe/react-sdk @tanstack/react-query / yarn add @zama-fhe/react-sdk @tanstack/react-query
```

### Development

**Prerequisites:** Node.js >= 26.13, pnpm >= 11

```bash
pnpm install                # Install dependencies
pnpm build                  # Build all (sdk first, then react-sdk)
pnpm test                   # Watch mode
pnpm test:run               # Single run
pnpm typecheck              # Type checking
pnpm lint                   # Linting
pnpm format:check           # Formatting check
```

**E2E tests:**

```bash
pnpm e2e:test                 # Run Playwright E2E tests
pnpm e2e:test:ui              # Playwright UI mode
```

> **Note:** The `forge-fhevm` submodule and its soldeer dependencies are installed automatically by `pnpm install`.

See [CONTRIBUTING.md](./CONTRIBUTING.md) for the full contributor guide (branching, PRs, code style, architecture).

### Claude Code Setup

This repository includes a [Claude Code](https://docs.anthropic.com/en/docs/claude-code) configuration in `claude-setup/settings.json`. It provides:

- **Auto-allowed commands** — `pnpm build`, `pnpm test`, `pnpm lint`, `pnpm typecheck`, `pnpm format`, and git diff variants run without prompting.
- **Denied reads** — `.env` files and `.next/` are blocked to prevent accidental secret exposure.
- **Ask-before-running** — destructive commands (`rm`), remote pushes (`git push`), and release commands require explicit approval.
- **Hooks**: after each write or edit, the edited file goes through the same checks as the pre-commit hook (`lint-staged.config.mjs`): `oxlint --fix` and `ast-grep` for JS/TS, then `oxfmt`, then the em dash check. Before Claude ends a turn with TypeScript changes, `pnpm typecheck` runs, and with uncommitted changes to e2e tests or the story files, `pnpm test:stories` runs. Errors go back to Claude to fix.
- **Custom skills** — custom skills required for good development practices to contribute to this repo.

To use it, install [Claude Code](https://docs.anthropic.com/en/docs/claude-code). The first `pnpm install` on a terminal offers to install the config from `origin/beta` and keep it in sync (CI skips it). After a branch checkout, including `git worktree add`, or a merge, git hooks install `.claude/` where it does not exist and sync an `origin/beta` install that is out of date. They leave an install from the checkout or a hand-made `.claude/` alone. The hooks live in the git directory and run only `origin/beta`'s copy of the setup script, so checking out a branch runs none of its code (`pnpm install` and commits still do).

- `pnpm setup:claude` installs from the checked-out branch, to try a `claude-setup/` change. The hooks then leave that worktree alone.
- `pnpm setup:claude --sync` switches to `origin/beta` and turns the hooks' sync back on.
- `pnpm setup:claude --off` stops the hooks in every worktree until the next `--sync`.

Setup replaces the `hooks` block, so put personal hooks in `.claude/settings.local.json`.

For agentic SDK integrations, start with [`llms.txt`](./llms.txt) as the compact documentation map. Use [`llms-full.txt`](./llms-full.txt) only with agents that support large context windows, and see [Build with an LLM](./docs/gitbook/src/tutorials/build-with-an-llm.md) for the recommended workflow.

### Contributing

There are two ways to contribute to Zama SDK:

- [Open issues](https://github.com/zama-ai/sdk/issues/new/choose) to report bugs and typos, or to suggest new ideas
- Request to become an official contributor by emailing hello@zama.ai.

Becoming an approved contributor involves signing our Contributor License Agreement (CLA). Only approved contributors can send pull requests, so please make sure to get in touch before you do!

### License

This software is distributed under the **BSD-3-Clause-Clear** license. Read [this](LICENSE) for more details.

## Resources

- [Documentation](https://docs.zama.org/protocol) — Official documentation of the Zama Protocol.
- [Awesome Zama – FHEVM](https://github.com/zama-ai/awesome-zama?tab=readme-ov-file#fhevm) — Curated articles, talks, and ecosystem projects.

## Support

🌟 If you find this project helpful or interesting, please consider giving it a star on GitHub! Your support helps to grow the community and motivates further development.

<a target="_blank" href="https://community.zama.org">
  💛 Community forum on Discourse
</a>

<p align="right">
  <a href="#about" > ↑ Back to top </a>
</p>
