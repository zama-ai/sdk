---
description: Deploy the Zama SDK daemon next to a Go or Rust application on your infrastructure.
---

# Deploy in production

{% hint style="warning" %}
The daemon and its Go and Rust clients are experimental. The wire protocol can change between minor versions, so upgrade the daemon image and the clients together.
{% endhint %}

Deploy one daemon per Go or Rust application instance. Run both on the same host or in the same Kubernetes pod, as the same UID, sharing a private Unix socket directory.

## Prerequisites

- Select the daemon image tag and client version from [Client and daemon compatibility](../reference/client-and-daemon-compatibility.md).
- Reserve one trust domain for each application-and-daemon pair. Read the [daemon trust model](../concepts/trust-boundary.md).
- Allow the daemon outbound access to your chain RPC endpoints and relayer.
- Choose a credential storage backend in [Configuration](../../guides/configuration.md), and provision any derivation secret through your secrets manager.

There is no network listener. Keep the application and its daemon on the same host or in the same pod, and don't expose the socket through a network proxy.

## Prepare the socket and storage

1. Give the daemon a socket directory owned by its UID with mode `0700`, and run the application as the same UID. The daemon refuses to start when the directory is shared with its group or other users, and the clients refuse a daemon that runs as another UID. On a shared volume whose root isn't private, such as a Kubernetes `emptyDir`, put the socket in a private subdirectory, and mount the volume writable only in containers that run as this UID. The Compose file below sets this up.
2. For daemon SQLite storage, provision a private writable volume for this daemon and set `ZAMA_SDK_DAEMON_STORAGE_DIR` to its mount path. The daemon creates one `0700` subdirectory per named store.
3. For application-owned storage, configure the backend in your application. The daemon needs no credential volume.

{% hint style="warning" %}
Two daemons must not share a SQLite credential volume: each named database is locked to one daemon. Replicas can share application-owned storage, but credential coordination does not span daemons, so concurrent replicas can race on the same user's credentials and cause extra signature prompts.
{% endhint %}

## Verify and pin the image

Each release signs the image and stores the signature, build provenance, and an SBOM next to it on GitHub Container Registry. Before the first deployment of a version, and before every upgrade, resolve the release tag to its digest, verify that digest, and pin it. A tag can be moved; a digest cannot.

{% hint style="info" %}
The checks below apply to images built by `daemon-image-build.yml`. Older images were built and signed by `zama-ai/sdk/.github/workflows/release.yml`: every release up to 3.9.1, and the 3.9.2 and 4.0.0 prereleases published before the change. Verify those with [the commands for 3.9.1](https://github.com/zama-ai/sdk/blob/v3.9.1/docs/gitbook/src/native/operations/run-in-production.md#verify-and-pin-the-image).
{% endhint %}

Resolve the tag first, so the digest you verify is the digest you pin:

```bash
export ZAMA_SDK_VERSION=3.9.1
export ZAMA_SDK_DAEMON_DIGEST="$(docker buildx imagetools inspect "ghcr.io/zama-ai/sdk-daemon:${ZAMA_SDK_VERSION}" --format '{{ .Manifest.Digest }}')"
```

Then do the three checks below. The [GitHub CLI](https://cli.github.com/) needs a GitHub login, and any account works. `--bundle-from-oci` reads the attestations from the registry, next to the image, so you don't need access to any Zama repository.

**1. Check who built the image.** The build provenance must be signed by [`daemon-image-build.yml`](https://github.com/zama-ai/sdk/blob/main/.github/workflows/daemon-image-build.yml) on `main` of the public `zama-ai/sdk` repository, so you can read every step of the build. `--repo` and `--source-ref` check that `main` of `zama-ai/sdk-internal`, Zama's release repository, started the build:

```bash
gh attestation verify "oci://ghcr.io/zama-ai/sdk-daemon@${ZAMA_SDK_DAEMON_DIGEST}" --bundle-from-oci \
  --cert-identity https://github.com/zama-ai/sdk/.github/workflows/daemon-image-build.yml@refs/heads/main \
  --repo zama-ai/sdk-internal --source-ref refs/heads/main --deny-self-hosted-runners
```

**2. Check that the image was built from the release tag.** The build writes the commit it built into the image index, and the signature above covers the index:

```bash
built="$(docker buildx imagetools inspect "ghcr.io/zama-ai/sdk-daemon@${ZAMA_SDK_DAEMON_DIGEST}" --raw \
  | jq -r '.annotations["org.opencontainers.image.revision"]')"
tagged="$(git ls-remote --tags https://github.com/zama-ai/sdk.git | awk -v tag="refs/tags/v${ZAMA_SDK_VERSION}" \
  '$2 == tag "^{}" { peeled = $1 } $2 == tag { direct = $1 } END { print (peeled != "" ? peeled : direct) }')"
[ "${built}" = "${tagged}" ] && echo "Built from v${ZAMA_SDK_VERSION} (${built})" || { echo "MISMATCH: ${built} vs ${tagged}"; false; }
```

**3. Check that the image passed the release scan.** `zama-ai/sdk-internal` signs the SBOM of each platform image only after the image passes its vulnerability scan. Check the image your Docker host runs; add `--format json` to read the SBOM:

```bash
arch="$(docker version --format '{{ .Server.Arch }}')"
platform_digest="$(docker buildx imagetools inspect "ghcr.io/zama-ai/sdk-daemon@${ZAMA_SDK_DAEMON_DIGEST}" \
  --format "{{ range .Manifest.Manifests }}{{ if eq .Platform.Architecture \"${arch}\" }}{{ .Digest }}{{ end }}{{ end }}")"
gh attestation verify "oci://ghcr.io/zama-ai/sdk-daemon@${platform_digest}" --bundle-from-oci \
  --cert-identity https://github.com/zama-ai/sdk-internal/.github/workflows/daemon-image.yml@refs/heads/main \
  --repo zama-ai/sdk-internal --source-ref refs/heads/main --deny-self-hosted-runners \
  --predicate-type https://spdx.dev/Document/v2.3
```

Without a GitHub login, do check 1 with [cosign](https://github.com/sigstore/cosign) instead. The image is signed with GitHub's own Sigstore instance, which has no public transparency log, so give cosign GitHub's trust root and turn off the transparency-log and SCT checks. `gh attestation trusted-root` works without a login. cosign can't check that the build ran on a GitHub-hosted runner, so prefer the `gh` command when you can:

```bash
gh attestation trusted-root | grep githubapp.com | head -n 1 > github_trusted_root.json
cosign verify-attestation "ghcr.io/zama-ai/sdk-daemon@${ZAMA_SDK_DAEMON_DIGEST}" --new-bundle-format \
  --trusted-root github_trusted_root.json --use-signed-timestamps --insecure-ignore-tlog=true --insecure-ignore-sct \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com \
  --certificate-identity https://github.com/zama-ai/sdk/.github/workflows/daemon-image-build.yml@refs/heads/main \
  --certificate-github-workflow-repository zama-ai/sdk-internal --certificate-github-workflow-ref refs/heads/main \
  --type slsaprovenance1
```

For check 3, use the same command with `--certificate-identity https://github.com/zama-ai/sdk-internal/.github/workflows/daemon-image.yml@refs/heads/main`, `--type https://spdx.dev/Document/v2.3`, and the platform digest.

If a check fails, don't deploy the image. Make sure the image is not an older one (see above), then report the failure as the [security policy](https://github.com/zama-ai/sdk/blob/main/SECURITY.md) describes.

Keep `ZAMA_SDK_DAEMON_DIGEST` exported. The Compose files below then pull `ghcr.io/zama-ai/sdk-daemon:<version>@sha256:…`, and Docker refuses any content that doesn't match.

Published images are re-scanned daily. A critical or high CVE in a published image is fixed with a patched release, so subscribe to releases and plan to [upgrade](upgrade-and-recover.md) when one ships.

## Run with Docker Compose

The [Compose file](https://raw.githubusercontent.com/zama-ai/sdk/main/packages/sdk-daemon/deploy/compose.yaml) runs the daemon with a read-only root filesystem, no Linux capabilities, a healthcheck and a stop grace period above its shutdown timeout, and keeps its socket and SQLite storage in named volumes. A new named volume copies the image's private directories, so the daemon starts without host directory setup. The image runs the daemon as UID `10000` and GID `10001`.

Include it from your application's `compose.yaml`. Run your application as the same UID and GID and mount the socket volume where it connects:

```yaml
include:
  - zama-sdk-daemon.yaml

services:
  app:
    image: your-registry/your-app:APP_VERSION
    user: "10000:10001"
    environment:
      DAEMON_SOCKET: /run/zama/sdk.sock
    volumes:
      - socket:/run/zama:ro
    depends_on:
      daemon:
        condition: service_healthy
```

Download the daemon file next to it, then start both:

```bash
export ZAMA_SDK_VERSION=3.9.1
curl -fsSL -o zama-sdk-daemon.yaml "https://raw.githubusercontent.com/zama-ai/sdk/v${ZAMA_SDK_VERSION}/packages/sdk-daemon/deploy/compose.yaml"
docker compose up -d --wait
```

Set `ZAMA_SDK_VERSION` to the version of your Go module or Rust crate, and keep the `ZAMA_SDK_DAEMON_DIGEST` you verified above exported. `--wait` returns once the daemon's healthcheck passes. This works on Linux and on Docker Desktop.

### Application on a Linux host

When your application runs directly on a Linux host rather than in a container, use the [host Compose file](https://raw.githubusercontent.com/zama-ai/sdk/main/packages/sdk-daemon/deploy/compose.host.yaml). It mounts `socket` and `storage` directories next to the file and runs the daemon as your application's user, so the application can open the socket. Docker Desktop can't share a socket with a host process, so this applies to Linux only.

From the directory that will hold the daemon's files, replace `myapp` with the user your application runs as:

```bash
export ZAMA_SDK_VERSION=3.9.1
curl -fsSL -o compose.yaml "https://raw.githubusercontent.com/zama-ai/sdk/v${ZAMA_SDK_VERSION}/packages/sdk-daemon/deploy/compose.host.yaml"
sudo install -d -m 700 -o myapp -g myapp socket storage
ZAMA_SDK_DAEMON_UID="$(id -u myapp)" ZAMA_SDK_DAEMON_GID="$(id -g myapp)" docker compose up -d --wait
```

The daemon rejects directories that aren't private to its user, so create them before starting. Point the application at `socket/sdk.sock` in that directory. This file reads `ZAMA_SDK_DAEMON_DIGEST` too.

## Back up daemon SQLite storage

Treat the storage directory and every backup of it as sensitive. Each named store is a separate database in its own subdirectory.

1. Stop application writers and the daemon. The daemon holds each database lock while it runs.
2. Back up the whole storage directory with your backup tooling, preserving ownership and `0700` permissions.
   With the Compose file, the storage is the `storage` named volume, prefixed with your Compose project name. For example: `docker run --rm -v myapp_storage:/data:ro -v "$PWD":/backup alpine tar czf /backup/zama-storage.tgz -C /data .`
3. Keep the derivation secret, if you use one, in your secrets manager. The backup doesn't contain it.

To restore, copy the backup into a private volume for one stopped daemon, check that the daemon UID owns it, then start the matching client and daemon versions. Recreate SDK contexts with the original store names and derivation secret, and confirm a decryption succeeds without a new wallet signature before returning to service.

For application-owned storage, use your backend's own backup and restore procedure while its writers are stopped.

## Telemetry

Relayer requests the daemon makes carry the SDK's [usage telemetry](../../guides/telemetry.md) headers, with `x-zama-sdk-runtime: daemon` and `x-zama-sdk-client` set to the client language (`go`, `rust`, or `unknown` for a custom client). The values carry no identifiers. Because the client and daemon must run the same version ([compatibility](../reference/client-and-daemon-compatibility.md)), `x-zama-sdk-version` also gives the client version.

Set `ZAMA_SDK_TELEMETRY` on the daemon process, not the application. `query` sends every field as a `zama_sdk_*` query parameter (`zama_sdk_runtime`, `zama_sdk_client`, ...) instead of a header, and `off` disables telemetry entirely:

```bash
ZAMA_SDK_TELEMETRY=off
```

Contexts on the cleartext transport send no telemetry.

## Verify the deployment

1. Confirm the daemon log contains `Daemon ready.` and the container keeps running.
2. Confirm the liveness probe or container healthcheck passes.
3. From your application, create an SDK context with its production configuration and run an operation that reaches the RPC endpoint and relayer your workload uses.
4. Restart the daemon, recreate the SDK context, and confirm stored credentials are reused without a new wallet signature.
5. Confirm your application records operation latency and error codes, and detects callback-channel failures.

Use [Monitor and troubleshoot](monitor-and-troubleshoot.md) for operational signals and [Upgrade the daemon](upgrade-and-recover.md) for replacements.
