package zama

import (
	"encoding/binary"
	"errors"
	"fmt"
	"math"
	"math/big"

	"github.com/ethereum/go-ethereum/common"
	pb "github.com/zama-ai/sdk/clients/go/v4/internal/gen/zama/sdk/v1beta1"
)

// ClearValueKind is the FHE type of a decrypted value, or marks one that has none.
type ClearValueKind uint8

const (
	ClearUnknown ClearValueKind = iota
	ClearBool
	ClearUint8
	ClearUint16
	ClearUint32
	ClearUint64
	ClearUint128
	ClearUint256
	ClearAddress
	// ClearUntypedZero is the all-zero encrypted value. It has no FHE type, so every accessor returns that type's zero.
	ClearUntypedZero
)

var clearValueKindNames = [...]string{"unknown", "bool", "uint8", "uint16", "uint32", "uint64", "uint128", "uint256", "address", "untyped zero"}

func (k ClearValueKind) String() string {
	if int(k) < len(clearValueKindNames) {
		return clearValueKindNames[k]
	}
	return fmt.Sprintf("ClearValueKind(%d)", uint8(k))
}

// ClearValue is a decrypted value. Each accessor succeeds only for its own kind, without widening, or for ClearUntypedZero.
type ClearValue struct {
	kind ClearValueKind
	// Big-endian, right-aligned.
	word [32]byte
}

func (v ClearValue) Kind() ClearValueKind { return v.kind }

func (v ClearValue) Bool() (bool, error) {
	word, err := v.as(ClearBool)
	return word[31] == 1, err
}

func (v ClearValue) Uint8() (uint8, error) {
	word, err := v.as(ClearUint8)
	return word[31], err
}

func (v ClearValue) Uint16() (uint16, error) {
	word, err := v.as(ClearUint16)
	return binary.BigEndian.Uint16(word[30:]), err
}

func (v ClearValue) Uint32() (uint32, error) {
	word, err := v.as(ClearUint32)
	return binary.BigEndian.Uint32(word[28:]), err
}

func (v ClearValue) Uint64() (uint64, error) {
	word, err := v.as(ClearUint64)
	return binary.BigEndian.Uint64(word[24:]), err
}

func (v ClearValue) Uint128() (*big.Int, error) { return v.bigInt(ClearUint128) }

func (v ClearValue) Uint256() (*big.Int, error) { return v.bigInt(ClearUint256) }

func (v ClearValue) Address() (common.Address, error) {
	word, err := v.as(ClearAddress)
	return common.BytesToAddress(word[:]), err
}

// as returns a zeroed word on mismatch, so a failed accessor never exposes the clear value.
func (v ClearValue) as(want ClearValueKind) ([32]byte, error) {
	if v.kind != want && v.kind != ClearUntypedZero {
		return [32]byte{}, fmt.Errorf("clear value is %s, not %s", v.kind, want)
	}
	return v.word, nil
}

func (v ClearValue) bigInt(want ClearValueKind) (*big.Int, error) {
	word, err := v.as(want)
	if err != nil {
		return nil, err
	}
	return new(big.Int).SetBytes(word[:]), nil
}

func clearValue(value *pb.ClearValue) (ClearValue, error) {
	if value == nil {
		return ClearValue{}, errors.New("missing clear value")
	}
	switch v := value.Value.(type) {
	case *pb.ClearValue_BoolValue:
		var encoded uint64
		if v.BoolValue {
			encoded = 1
		}
		return smallClearValue(ClearBool, encoded, 1)
	case *pb.ClearValue_Uint8Value:
		return smallClearValue(ClearUint8, uint64(v.Uint8Value), math.MaxUint8)
	case *pb.ClearValue_Uint16Value:
		return smallClearValue(ClearUint16, uint64(v.Uint16Value), math.MaxUint16)
	case *pb.ClearValue_Uint32Value:
		return smallClearValue(ClearUint32, uint64(v.Uint32Value), math.MaxUint32)
	case *pb.ClearValue_Uint64Value:
		return smallClearValue(ClearUint64, v.Uint64Value, math.MaxUint64)
	case *pb.ClearValue_Uint128Value:
		return bytesClearValue(ClearUint128, v.Uint128Value, 16)
	case *pb.ClearValue_Uint256Value:
		return bytesClearValue(ClearUint256, v.Uint256Value, 32)
	case *pb.ClearValue_AddressValue:
		return bytesClearValue(ClearAddress, v.AddressValue, common.AddressLength)
	case *pb.ClearValue_UntypedZero:
		return ClearValue{kind: ClearUntypedZero}, nil
	default:
		return ClearValue{}, errors.New("unknown clear value type")
	}
}

func smallClearValue(kind ClearValueKind, value, limit uint64) (ClearValue, error) {
	if value > limit {
		return ClearValue{}, fmt.Errorf("invalid %s clear value: out of range", kind)
	}
	result := ClearValue{kind: kind}
	binary.BigEndian.PutUint64(result.word[24:], value)
	return result, nil
}

func bytesClearValue(kind ClearValueKind, encoded []byte, length int) (ClearValue, error) {
	if len(encoded) != length {
		return ClearValue{}, fmt.Errorf("invalid %s clear value: want %d bytes, got %d", kind, length, len(encoded))
	}
	result := ClearValue{kind: kind}
	copy(result.word[len(result.word)-length:], encoded)
	return result, nil
}
