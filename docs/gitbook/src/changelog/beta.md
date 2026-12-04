---
title: Beta
description: Unreleased changes on the prerelease (beta) line, not yet in a stable release.
---

# Beta

{% hint style="warning" %}
**Unreleased.** The changes on this page are on the prerelease (`beta`) line and are **not yet available in a stable release**. They ship with the next stable release, at which point this page is retitled to that version and folded into the version list above. Treat everything here as a preview: details may still change before release.
{% endhint %}

## Daemon

**New verify commands for the daemon image.** From this release on, `ghcr.io/zama-ai/sdk-daemon` is built by the public [`daemon-image-build.yml`](https://github.com/zama-ai/sdk/blob/main/.github/workflows/daemon-image-build.yml) workflow and scanned before it is published, so the signer in the verify commands changes. Earlier releases verify with the commands in the docs of their own version. See [Verify and pin the image](../native/operations/run-in-production.md#verify-and-pin-the-image).
