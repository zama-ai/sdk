---
title: Beta
description: Unreleased changes on the prerelease (beta) line, not yet in a stable release.
---

# Beta

{% hint style="warning" %}
**Unreleased.** The changes on this page are on the prerelease (`beta`) line and are **not yet available in a stable release**. They ship with the next stable release, at which point this page is retitled to that version and folded into the version list above. Treat everything here as a preview: details may still change before release.
{% endhint %}

## Daemon

**New verify commands for the daemon image.** From this release on, `ghcr.io/zama-ai/sdk-daemon` is built by the public [`daemon-image-build.yml`](https://github.com/zama-ai/sdk/blob/main/.github/workflows/daemon-image-build.yml) workflow, started from `zama-ai/sdk-internal`, Zama's release repository. The signer and repository in the verify commands change, and a new check confirms that the image passed the release scan. Older images, including every release up to 3.9.1, verify with [the commands for 3.9.1](https://github.com/zama-ai/sdk/blob/v3.9.1/docs/gitbook/src/native/operations/run-in-production.md#verify-and-pin-the-image). See [Verify and pin the image](../native/operations/run-in-production.md#verify-and-pin-the-image).
