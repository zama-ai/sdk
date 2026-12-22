package zama

import (
	"fmt"
	"maps"
	"net/url"
	"slices"
	"strings"

	pb "github.com/zama-ai/sdk/clients/go/v4/internal/gen/zama/sdk/v1beta1"
)

type ModuleVersions interface{ wire() *pb.ModuleVersions }

type AutoModuleVersions struct{}

func (AutoModuleVersions) wire() *pb.ModuleVersions {
	return &pb.ModuleVersions{Selection: &pb.ModuleVersions_Auto{Auto: &pb.Empty{}}}
}

type TfheVersion string

type KmsVersion string

type CompatibilityCheck string

const (
	CompatibilityCheckThrow CompatibilityCheck = "throw"
	CompatibilityCheckWarn  CompatibilityCheck = "warn"
	CompatibilityCheckOff   CompatibilityCheck = "off"
)

type WasmAssetLoadMode string

const (
	WasmAssetLoadModeAuto              WasmAssetLoadMode = "auto"
	WasmAssetLoadModeEmbeddedBase64    WasmAssetLoadMode = "embedded-base64"
	WasmAssetLoadModeVerifiedBlob      WasmAssetLoadMode = "verified-blob"
	WasmAssetLoadModePrecheckDirectURL WasmAssetLoadMode = "precheck-direct-url"
	WasmAssetLoadModeTrustedDirectURL  WasmAssetLoadMode = "trusted-direct-url"
)

func optionalString[T ~string](value T) *string {
	if value == "" {
		return nil
	}
	sent := string(value)
	return &sent
}

type PinnedModuleVersions struct {
	TFHE               TfheVersion
	KMS                KmsVersion
	CheckCompatibility CompatibilityCheck
}

func (v PinnedModuleVersions) wire() *pb.ModuleVersions {
	return &pb.ModuleVersions{Selection: &pb.ModuleVersions_Pinned{Pinned: &pb.PinnedModuleVersions{
		Tfhe:               optionalString(v.TFHE),
		Kms:                optionalString(v.KMS),
		CheckCompatibility: optionalString(v.CheckCompatibility),
	}}}
}

// ProcessRuntime is applied once per daemon process; the first SDK config wins.
type ProcessRuntime struct {
	WasmAssetLoadMode WasmAssetLoadMode
	ModuleVersions    ModuleVersions
	SingleThread      *bool
	NumberOfThreads   *uint32
	Auth              RelayerAuth
}

func (r ProcessRuntime) wire() *pb.ProcessRuntimeConfig {
	result := &pb.ProcessRuntimeConfig{
		WasmAssetLoadMode: optionalString(r.WasmAssetLoadMode),
		SingleThread:      r.SingleThread,
		NumberOfThreads:   r.NumberOfThreads,
	}
	if r.ModuleVersions != nil {
		result.ModuleVersions = r.ModuleVersions.wire()
	}
	if r.Auth != nil {
		result.Auth = r.Auth.wire()
	}
	return result
}

type ProviderBatch interface{ wire() *pb.ProviderBatch }

type ProviderBatchEnabled bool

func (enabled ProviderBatchEnabled) wire() *pb.ProviderBatch {
	return &pb.ProviderBatch{Selection: &pb.ProviderBatch_Enabled{Enabled: bool(enabled)}}
}

type ProviderBatchOptions struct {
	BatchSize *uint32
	Wait      *uint32
}

func (options ProviderBatchOptions) wire() *pb.ProviderBatch {
	return &pb.ProviderBatch{Selection: &pb.ProviderBatch_Options{Options: &pb.ProviderBatchOptions{
		BatchSize: options.BatchSize,
		Wait:      options.Wait,
	}}}
}

// ProviderHeaders formats with every value redacted since headers often carry credentials.
type ProviderHeaders map[string]string

func (h ProviderHeaders) Format(state fmt.State, verb rune) {
	entries := make([]string, 0, len(h))
	for _, key := range slices.Sorted(maps.Keys(h)) {
		entries = append(entries, key+":[REDACTED]")
	}
	_, _ = state.Write([]byte("map[" + strings.Join(entries, " ") + "]"))
}

type ProviderOptions struct {
	Headers         ProviderHeaders
	Timeout         *uint32
	RetryCount      *uint32
	RetryDelay      *uint32
	Batch           ProviderBatch
	PollingInterval *uint32
}

func (options ProviderOptions) wire() *pb.HttpProviderConfig {
	result := &pb.HttpProviderConfig{
		Timeout:         options.Timeout,
		RetryCount:      options.RetryCount,
		RetryDelay:      options.RetryDelay,
		PollingInterval: options.PollingInterval,
	}
	if options.Headers != nil {
		result.Headers = &pb.HttpHeaders{Entries: options.Headers}
	}
	if options.Batch != nil {
		result.Batch = options.Batch.wire()
	}
	return result
}

// RelayerTransport aliases the wire enum values; String renders the wire name.
type RelayerTransport int32

const (
	RelayerNode      = RelayerTransport(pb.RelayerTransport_RELAYER_TRANSPORT_NODE)
	RelayerCleartext = RelayerTransport(pb.RelayerTransport_RELAYER_TRANSPORT_CLEARTEXT)
)

func (transport RelayerTransport) String() string { return pb.RelayerTransport(transport).String() }

type RelayerConfig struct {
	Transport RelayerTransport
	Options   *RelayerOptions
}

func (config RelayerConfig) wire() *pb.RelayerConfig {
	result := &pb.RelayerConfig{Transport: pb.RelayerTransport(config.Transport)}
	if config.Options != nil {
		result.Options = config.Options.wire()
	}
	return result
}

type RelayerOptions struct {
	Timeout          *uint32
	Debug            *bool
	BatchRPCCalls    *bool
	ModuleVersions   ModuleVersions
	FHEEncryptionKey *FHEEncryptionKey
	Cache            *CacheOptions
}

// CacheOptions sets the daemon's cache TTLs, in milliseconds. A TTL defaults to
// 24 hours, its maximum; zero turns that cache off.
type CacheOptions struct {
	KeyMaterialTTL        *uint32
	KMSContextTTL         *uint32
	CoprocessorSignersTTL *uint32
	// RefreshRetryDelay is the wait before retrying a request that failed on an
	// outdated value, in milliseconds. Defaults to 1000, at most 10000.
	RefreshRetryDelay *uint32
}

func (options CacheOptions) wire() *pb.CacheOptions {
	return &pb.CacheOptions{
		KeyMaterialTtl:        options.KeyMaterialTTL,
		KmsContextTtl:         options.KMSContextTTL,
		CoprocessorSignersTtl: options.CoprocessorSignersTTL,
		RefreshRetryDelay:     options.RefreshRetryDelay,
	}
}

func (options RelayerOptions) wire() *pb.RelayerOptions {
	result := &pb.RelayerOptions{
		Timeout:       options.Timeout,
		Debug:         options.Debug,
		BatchRpcCalls: options.BatchRPCCalls,
	}
	if options.ModuleVersions != nil {
		result.ModuleVersions = options.ModuleVersions.wire()
	}
	if options.FHEEncryptionKey != nil {
		result.FheEncryptionKey = options.FHEEncryptionKey.wire()
	}
	if options.Cache != nil {
		result.Cache = options.Cache.wire()
	}
	return result
}

type FHEPublicKeyBytes struct {
	ID    string
	Bytes []byte
}

type FHECRSBytes struct {
	ID       string
	Capacity uint32
	Bytes    []byte
}

type FHEEncryptionKeyMetadata struct {
	RelayerURL string
	ChainID    uint64
}

// Format prints only the relayer URL origin since paths, queries and userinfo can carry API keys.
func (metadata FHEEncryptionKeyMetadata) Format(state fmt.State, verb rune) {
	_, _ = fmt.Fprintf(state, "{RelayerURL:%s ChainID:%d}", urlOrigin(metadata.RelayerURL), metadata.ChainID)
}

func urlOrigin(raw string) string {
	parsed, err := url.Parse(raw)
	if err != nil || parsed.Scheme == "" || parsed.Hostname() == "" {
		return "[REDACTED]"
	}
	return parsed.Scheme + "://" + strings.TrimSuffix(parsed.Host, ":")
}

type FHEEncryptionKey struct {
	PublicKeyBytes FHEPublicKeyBytes
	CRSBytes       FHECRSBytes
	Metadata       FHEEncryptionKeyMetadata
}

func (key FHEEncryptionKey) wire() *pb.FheEncryptionKey {
	return &pb.FheEncryptionKey{
		PublicKeyBytes: &pb.FhePublicKeyBytes{Id: key.PublicKeyBytes.ID, Bytes: key.PublicKeyBytes.Bytes},
		CrsBytes:       &pb.FheCrsBytes{Id: key.CRSBytes.ID, Capacity: key.CRSBytes.Capacity, Bytes: key.CRSBytes.Bytes},
		Metadata:       &pb.FheEncryptionKeyMetadata{RelayerUrl: key.Metadata.RelayerURL, ChainId: key.Metadata.ChainID},
	}
}

type DerivationSecret interface {
	wire() *pb.DerivationSecret
}

func wireDerivationSecret(secret DerivationSecret) *pb.DerivationSecret {
	if secret == nil {
		return nil
	}
	return secret.wire()
}

type redactedDerivationSecret struct{}

func (redactedDerivationSecret) String() string   { return "[REDACTED]" }
func (redactedDerivationSecret) GoString() string { return "[REDACTED]" }
func (redactedDerivationSecret) Format(state fmt.State, verb rune) {
	_, _ = state.Write([]byte("[REDACTED]"))
}

type missingDerivationSecret struct{ redactedDerivationSecret }
type textDerivationSecret struct {
	redactedDerivationSecret
	value string
}
type bytesDerivationSecret struct {
	redactedDerivationSecret
	value []byte
}

// MissingDerivationSecret sends protection enabled with no derivation secret value.
func MissingDerivationSecret() DerivationSecret { return missingDerivationSecret{} }
func TextDerivationSecret(value string) DerivationSecret {
	return textDerivationSecret{value: value}
}
func BytesDerivationSecret(value []byte) DerivationSecret {
	return bytesDerivationSecret{value: append([]byte{}, value...)}
}
func (missingDerivationSecret) wire() *pb.DerivationSecret { return &pb.DerivationSecret{} }
func (s textDerivationSecret) wire() *pb.DerivationSecret {
	return &pb.DerivationSecret{Value: &pb.DerivationSecret_Text{Text: s.value}}
}
func (s bytesDerivationSecret) wire() *pb.DerivationSecret {
	return &pb.DerivationSecret{Value: &pb.DerivationSecret_Bytes{Bytes: append([]byte{}, s.value...)}}
}
