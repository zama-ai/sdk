package zama

import (
	"bytes"
	"fmt"
	"math"
	"math/big"
	"reflect"
	"testing"

	"github.com/ethereum/go-ethereum/common"
	pb "github.com/zama-ai/sdk/clients/go/v4/internal/gen/zama/sdk/v1beta1"
)

var clearAccessors = map[ClearValueKind]func(ClearValue) (any, error){
	ClearBool:    func(v ClearValue) (any, error) { return v.Bool() },
	ClearUint8:   func(v ClearValue) (any, error) { return v.Uint8() },
	ClearUint16:  func(v ClearValue) (any, error) { return v.Uint16() },
	ClearUint32:  func(v ClearValue) (any, error) { return v.Uint32() },
	ClearUint64:  func(v ClearValue) (any, error) { return v.Uint64() },
	ClearUint128: func(v ClearValue) (any, error) { return v.Uint128() },
	ClearUint256: func(v ClearValue) (any, error) { return v.Uint256() },
	ClearAddress: func(v ClearValue) (any, error) { return v.Address() },
}

func maxUint(bits uint) *big.Int {
	return new(big.Int).Sub(new(big.Int).Lsh(big.NewInt(1), bits), big.NewInt(1))
}

func TestClearValueDecodesEveryKind(t *testing.T) {
	address := common.HexToAddress("0x1111111111111111111111111111111111111111")
	for _, test := range []struct {
		wire *pb.ClearValue
		kind ClearValueKind
		want any
	}{
		{&pb.ClearValue{Value: &pb.ClearValue_BoolValue{BoolValue: true}}, ClearBool, true},
		{&pb.ClearValue{Value: &pb.ClearValue_BoolValue{BoolValue: false}}, ClearBool, false},
		{&pb.ClearValue{Value: &pb.ClearValue_Uint8Value{Uint8Value: math.MaxUint8}}, ClearUint8, uint8(math.MaxUint8)},
		{&pb.ClearValue{Value: &pb.ClearValue_Uint16Value{Uint16Value: math.MaxUint16}}, ClearUint16, uint16(math.MaxUint16)},
		{&pb.ClearValue{Value: &pb.ClearValue_Uint32Value{Uint32Value: math.MaxUint32}}, ClearUint32, uint32(math.MaxUint32)},
		{&pb.ClearValue{Value: &pb.ClearValue_Uint64Value{Uint64Value: math.MaxUint64}}, ClearUint64, uint64(math.MaxUint64)},
		{&pb.ClearValue{Value: &pb.ClearValue_Uint128Value{Uint128Value: bytes.Repeat([]byte{0xff}, 16)}}, ClearUint128, maxUint(128)},
		{&pb.ClearValue{Value: &pb.ClearValue_Uint256Value{Uint256Value: bytes.Repeat([]byte{0xff}, 32)}}, ClearUint256, maxUint(256)},
		{&pb.ClearValue{Value: &pb.ClearValue_AddressValue{AddressValue: address.Bytes()}}, ClearAddress, address},
	} {
		t.Run(fmt.Sprintf("%s %v", test.kind, test.want), func(t *testing.T) {
			value, err := clearValue(test.wire)
			if err != nil || value.Kind() != test.kind {
				t.Fatalf("decoded kind %s: %v", value.Kind(), err)
			}
			got, err := clearAccessors[test.kind](value)
			if err != nil || !reflect.DeepEqual(got, test.want) {
				t.Fatalf("got %v (%v), want %v", got, err, test.want)
			}
		})
	}
}

func TestClearValueRejectsMalformedWire(t *testing.T) {
	uint128 := func(n int) *pb.ClearValue {
		return &pb.ClearValue{Value: &pb.ClearValue_Uint128Value{Uint128Value: make([]byte, n)}}
	}
	uint256 := func(n int) *pb.ClearValue {
		return &pb.ClearValue{Value: &pb.ClearValue_Uint256Value{Uint256Value: make([]byte, n)}}
	}
	address := func(n int) *pb.ClearValue {
		return &pb.ClearValue{Value: &pb.ClearValue_AddressValue{AddressValue: make([]byte, n)}}
	}
	for name, wire := range map[string]*pb.ClearValue{
		"missing value":   nil,
		"missing arm":     {},
		"uint8 overflow":  {Value: &pb.ClearValue_Uint8Value{Uint8Value: math.MaxUint8 + 1}},
		"uint16 overflow": {Value: &pb.ClearValue_Uint16Value{Uint16Value: math.MaxUint16 + 1}},
		"short uint128":   uint128(15),
		"long uint128":    uint128(17),
		"short uint256":   uint256(31),
		"long uint256":    uint256(33),
		"short address":   address(19),
		"long address":    address(21),
	} {
		t.Run(name, func(t *testing.T) {
			if value, err := clearValue(wire); err == nil {
				t.Fatalf("malformed value accepted as %s", value.Kind())
			}
		})
	}
}

func TestClearValueAccessorMismatch(t *testing.T) {
	decoded, err := clearValue(&pb.ClearValue{Value: &pb.ClearValue_Uint8Value{Uint8Value: 201}})
	if err != nil {
		t.Fatal(err)
	}
	for _, value := range []ClearValue{decoded, {}} {
		for kind, accessor := range clearAccessors {
			if kind == value.Kind() {
				continue
			}
			got, err := accessor(value)
			want := fmt.Sprintf("clear value is %s, not %s", value.Kind(), kind)
			if err == nil || err.Error() != want {
				t.Fatalf("%s read as %s: %v", value.Kind(), kind, err)
			}
			if !reflect.ValueOf(got).IsZero() {
				t.Fatalf("%s accessor exposed a value on mismatch: %v", kind, got)
			}
		}
	}
}

func TestClearValueUntypedZeroReadsAsEveryType(t *testing.T) {
	value, err := clearValue(&pb.ClearValue{Value: &pb.ClearValue_UntypedZero{UntypedZero: &pb.Empty{}}})
	if err != nil || value.Kind() != ClearUntypedZero {
		t.Fatalf("decoded kind %s: %v", value.Kind(), err)
	}
	for kind, accessor := range clearAccessors {
		got, err := accessor(value)
		if err != nil {
			t.Fatalf("%s: %v", kind, err)
		}
		if integer, ok := got.(*big.Int); ok {
			if integer == nil || integer.Sign() != 0 {
				t.Fatalf("%s: got %v, want 0", kind, integer)
			}
		} else if !reflect.ValueOf(got).IsZero() {
			t.Fatalf("%s: got %v, want zero", kind, got)
		}
	}
}

func TestClearValueBigIntsAreIndependentCopies(t *testing.T) {
	encoded := append(make([]byte, 31), 7)
	value, err := clearValue(&pb.ClearValue{Value: &pb.ClearValue_Uint256Value{Uint256Value: encoded}})
	if err != nil {
		t.Fatal(err)
	}
	encoded[31] = 9
	first, err := value.Uint256()
	if err != nil {
		t.Fatal(err)
	}
	first.SetInt64(1)
	if second, err := value.Uint256(); err != nil || second.Int64() != 7 {
		t.Fatalf("clear value mutated: %v %v", second, err)
	}
}
