---
title: Beta
description: Unreleased changes on the prerelease (beta) line, not yet in a stable release.
---

# Beta

{% hint style="warning" %}
**Unreleased.** The changes on this page are on the prerelease (`beta`) line and are **not yet available in a stable release**. They ship with the next stable release, at which point this page is retitled to that version and folded into the version list above. Treat everything here as a preview: details may still change before release.
{% endhint %}

## Daemon

**The daemon image moves to Docker Hub.** From this release on, the image is published as `docker.io/zamafhe/sdk-daemon`, signed by the same release workflow. Earlier releases stay on `ghcr.io/zama-ai/sdk-daemon`. The Compose file of each release names the right registry; if you set the image name yourself, or allow registries by name, change it when you upgrade. See [Verify and pin the image](../native/operations/run-in-production.md#verify-and-pin-the-image).
