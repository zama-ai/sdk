package zama

import (
	"errors"
	"fmt"

	"github.com/ethereum/go-ethereum/common"
	pb "github.com/zama-ai/sdk/clients/go/v4/internal/gen/zama/sdk/v1beta1"
)

type RelayerAuth interface{ wire() *pb.ChainAuth }

type ChainAuth = RelayerAuth

type BearerToken struct{ Token string }

func (a BearerToken) wire() *pb.ChainAuth {
	return &pb.ChainAuth{Credential: &pb.ChainAuth_BearerToken{BearerToken: a.Token}}
}
func (BearerToken) Format(state fmt.State, verb rune) { redactAuth(state) }

type APIKeyHeader struct {
	Value  string
	Header *string
}

func (a APIKeyHeader) wire() *pb.ChainAuth {
	return &pb.ChainAuth{Credential: &pb.ChainAuth_ApiKeyHeader{ApiKeyHeader: &pb.NamedCredential{Name: a.Header, Value: a.Value}}}
}
func (APIKeyHeader) Format(state fmt.State, verb rune) { redactAuth(state) }

type KeyVerification interface {
	wire() (*pb.KeyVerification, error)
}

// KMSGenerationContract is for an Ethereum host chain.
type KMSGenerationContract struct{ Address string }

func (k KMSGenerationContract) wire() (*pb.KeyVerification, error) {
	address, err := wireAddress("KMSGenerationContract.Address", k.Address)
	if err != nil {
		return nil, err
	}
	return &pb.KeyVerification{Target: &pb.KeyVerification_Contract{Contract: address}}, nil
}

// KeyVerificationChain is for any other host chain: the Ethereum chain holding its KMSGeneration
// contract. ID must name an SDK preset; nil fields inherit it.
type KeyVerificationChain struct {
	ID                           uint64
	Network                      *string
	KMSGenerationContractAddress *string
}

func (k KeyVerificationChain) wire() (*pb.KeyVerification, error) {
	chain := &pb.KeyVerificationChain{Id: k.ID, Network: k.Network}
	if k.KMSGenerationContractAddress != nil {
		address, err := wireAddress("KeyVerificationChain.KMSGenerationContractAddress", *k.KMSGenerationContractAddress)
		if err != nil {
			return nil, err
		}
		chain.KmsGenerationContractAddress = address
	}
	return &pb.KeyVerification{Target: &pb.KeyVerification_Chain{Chain: chain}}, nil
}

func wireAddress(name, value string) ([]byte, error) {
	if !common.IsHexAddress(value) {
		return nil, fmt.Errorf("%s must be a 20-byte hex address", name)
	}
	return common.HexToAddress(value).Bytes(), nil
}

func redactAuth(state fmt.State) {
	_, _ = state.Write([]byte("[REDACTED]"))
}

type ChainConfig struct {
	ID                                        uint64
	Network                                   *string
	GatewayChainID                            *uint64
	RelayerURL                                *string
	ACLContractAddress                        *string
	KMSContractAddress                        *string
	InputVerifierContractAddress              *string
	VerifyingContractAddressDecryption        *string
	VerifyingContractAddressInputVerification *string
	ProtocolConfigContractAddress             *string
	RegistryAddress                           *string
	ExecutorAddress                           *string
	KeyVerification                           KeyVerification
	Auth                                      RelayerAuth
	Provider                                  *ProviderOptions
}

type SDKConfig struct {
	Events                           *EventHandlers
	ProcessRuntime                   *ProcessRuntime
	Relayers                         map[uint64]RelayerConfig
	TransportKeyPairDerivationSecret DerivationSecret
	ChainID                          *uint64
	RPCURL                           *string
	Chains                           []ChainConfig
	Auth                             RelayerAuth
	PermitTTL                        *uint32
	TransportKeyPairTTL              *uint32
	TransportKeyPairScope            *string
	RegistryTTL                      *uint32
	Storage                          StorageConfig
	PermitStorage                    *StorageConfig
}

func NewSDKConfig(chainID uint64, rpcURL string) SDKConfig {
	return SDKConfig{ChainID: &chainID, RPCURL: &rpcURL}
}

func (c SDKConfig) wire() (*pb.ContextConfig, error) {
	chains := c.Chains
	switch {
	case chains != nil:
		if len(chains) == 0 || c.RPCURL != nil || c.Auth != nil {
			return nil, errors.New("chains must be nonempty and cannot be combined with RPCURL or Auth")
		}
	case c.ChainID != nil:
		chains = []ChainConfig{{ID: *c.ChainID, Network: c.RPCURL, Auth: c.Auth}}
	case c.RPCURL != nil || c.Auth != nil:
		return nil, errors.New("RPCURL and Auth require ChainID")
	}
	result := &pb.ContextConfig{
		ChainId:               c.ChainID,
		PermitTtl:             c.PermitTTL,
		TransportKeyPairTtl:   c.TransportKeyPairTTL,
		TransportKeyPairScope: c.TransportKeyPairScope,
		RegistryTtl:           c.RegistryTTL,
	}
	if c.ProcessRuntime != nil {
		result.ProcessRuntime = c.ProcessRuntime.wire()
	}
	if c.Relayers != nil {
		result.Relayers = &pb.RelayerMap{Entries: make(map[uint64]*pb.RelayerConfig, len(c.Relayers))}
		for chainID, relayer := range c.Relayers {
			result.Relayers.Entries[chainID] = relayer.wire()
		}
	}
	for _, chain := range chains {
		value, err := chain.wire()
		if err != nil {
			return nil, err
		}
		result.Chains = append(result.Chains, value)
	}
	return result, nil
}

func (c ChainConfig) wire() (*pb.ChainConfig, error) {
	result := &pb.ChainConfig{Id: c.ID, Network: c.Network, GatewayChainId: c.GatewayChainID, RelayerUrl: c.RelayerURL}
	if c.Auth != nil {
		result.Auth = c.Auth.wire()
	}
	if c.Provider != nil {
		result.Provider = c.Provider.wire()
	}
	if c.KeyVerification != nil {
		keyVerification, err := c.KeyVerification.wire()
		if err != nil {
			return nil, err
		}
		result.KeyVerification = keyVerification
	}
	for _, field := range []struct {
		name      string
		value     *string
		target    *[]byte
		clearable bool
	}{
		{"ACLContractAddress", c.ACLContractAddress, &result.AclContractAddress, false},
		{"KMSContractAddress", c.KMSContractAddress, &result.KmsContractAddress, false},
		{"InputVerifierContractAddress", c.InputVerifierContractAddress, &result.InputVerifierContractAddress, false},
		{"VerifyingContractAddressDecryption", c.VerifyingContractAddressDecryption, &result.VerifyingContractAddressDecryption, false},
		{"VerifyingContractAddressInputVerification", c.VerifyingContractAddressInputVerification, &result.VerifyingContractAddressInputVerification, false},
		{"ProtocolConfigContractAddress", c.ProtocolConfigContractAddress, &result.ProtocolConfigContractAddress, false},
		{"RegistryAddress", c.RegistryAddress, &result.RegistryAddress, true},
		{"ExecutorAddress", c.ExecutorAddress, &result.ExecutorAddress, true},
	} {
		if field.value == nil {
			continue
		}
		if field.clearable && *field.value == "" {
			*field.target = []byte{}
			continue
		}
		address, err := wireAddress(field.name, *field.value)
		if err != nil {
			return nil, err
		}
		*field.target = address
	}
	return result, nil
}

type SignerConfig struct {
	Account       *WalletAccount
	SignTypedData SignTypedDataFunc
	WriteContract WriteContractFunc
}

func (s SignerConfig) enabled() bool { return s.SignTypedData != nil || s.WriteContract != nil }
