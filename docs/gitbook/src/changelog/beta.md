---
title: Beta
description: Unreleased changes on the prerelease (beta) line, not yet in a stable release.
---

# Beta

{% hint style="warning" %}
**Unreleased.** The changes on this page are on the prerelease (`beta`) line and are **not yet available in a stable release**. They ship with the next stable release, at which point this page is retitled to that version and folded into the version list above. Treat everything here as a preview: details may still change before release.
{% endhint %}

## Daemon

**The daemon image moves from `ghcr.io/zama-ai/sdk-daemon` to `ghcr.io/zama-ai/sdk/sdk-daemon`.** Releases from this one on are published only under the new name, with new verify commands. Earlier releases stay under the old name. Update the image name in your deployment files when you upgrade. See [Verify and pin the image](../native/operations/run-in-production.md#verify-and-pin-the-image).
