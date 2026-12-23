package zama

import (
	"context"
	"errors"
	"fmt"
	"math/big"

	"github.com/ethereum/go-ethereum/common"
	pb "github.com/zama-ai/sdk/clients/go/v4/internal/gen/zama/sdk/v1beta1"
	"google.golang.org/grpc"
)

type EncryptInput struct {
	wire *pb.EncryptInput
	err  error
}

type EncryptParams struct {
	Values          []EncryptInput
	ContractAddress common.Address
	UserAddress     common.Address
}

type EncryptOptions struct {
	// TimeoutMS is the SDK relayer timeout, not the ctx deadline; nil keeps the SDK default.
	TimeoutMS *uint32
}

type EncryptResult struct {
	EncryptedValues []common.Hash
	InputProof      []byte
}

func Ebool(value bool) EncryptInput {
	return EncryptInput{wire: &pb.EncryptInput{Value: &pb.EncryptInput_Ebool{Ebool: value}}}
}

func Euint8(value uint8) EncryptInput {
	return EncryptInput{wire: &pb.EncryptInput{Value: &pb.EncryptInput_Euint8{Euint8: uint32(value)}}}
}

func Euint16(value uint16) EncryptInput {
	return EncryptInput{wire: &pb.EncryptInput{Value: &pb.EncryptInput_Euint16{Euint16: uint32(value)}}}
}

func Euint32(value uint32) EncryptInput {
	return EncryptInput{wire: &pb.EncryptInput{Value: &pb.EncryptInput_Euint32{Euint32: value}}}
}

func Euint64(value uint64) EncryptInput {
	return EncryptInput{wire: &pb.EncryptInput{Value: &pb.EncryptInput_Euint64{Euint64: value}}}
}

// Euint128 takes a value in [0, 2^128); Encrypt reports a nil or out-of-range one.
func Euint128(value *big.Int) EncryptInput {
	encoded, err := bigEndian("euint128 value", value, 16)
	return EncryptInput{wire: &pb.EncryptInput{Value: &pb.EncryptInput_Euint128{Euint128: encoded}}, err: err}
}

// Euint256 takes a value in [0, 2^256); Encrypt reports a nil or out-of-range one.
func Euint256(value *big.Int) EncryptInput {
	encoded, err := bigEndian("euint256 value", value, 32)
	return EncryptInput{wire: &pb.EncryptInput{Value: &pb.EncryptInput_Euint256{Euint256: encoded}}, err: err}
}

func Eaddress(value common.Address) EncryptInput {
	return EncryptInput{wire: &pb.EncryptInput{Value: &pb.EncryptInput_Eaddress{Eaddress: value.Bytes()}}}
}

func (s *SDKContext) Encrypt(ctx context.Context, params EncryptParams, options EncryptOptions) (*EncryptResult, error) {
	values := make([]*pb.EncryptInput, len(params.Values))
	for i, value := range params.Values {
		if value.err != nil {
			return nil, fmt.Errorf("encryption input %d: %w", i, value.err)
		}
		if value.wire == nil {
			return nil, fmt.Errorf("encryption input %d: missing value", i)
		}
		values[i] = value.wire
	}
	response, err := call(ctx, s, func(ctx context.Context, op *pb.Operation, trailer grpc.CallOption) (*pb.EncryptResponse, error) {
		return s.client.rpc.Encrypt(ctx, &pb.EncryptRequest{
			Operation:       op,
			Values:          values,
			ContractAddress: params.ContractAddress.Bytes(),
			UserAddress:     params.UserAddress.Bytes(),
			TimeoutMs:       options.TimeoutMS,
		}, trailer)
	})
	if err != nil {
		return nil, err
	}
	if len(response.EncryptedValues) != len(params.Values) {
		return nil, errors.New("encrypted value count does not match inputs")
	}
	result := &EncryptResult{EncryptedValues: make([]common.Hash, len(response.EncryptedValues)), InputProof: response.InputProof}
	for i, value := range response.EncryptedValues {
		hash, err := hashFromWire(value, "invalid encrypted value in response")
		if err != nil {
			return nil, err
		}
		result.EncryptedValues[i] = hash
	}
	return result, nil
}
