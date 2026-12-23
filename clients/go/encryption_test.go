package zama

import (
	"bytes"
	"context"
	"errors"
	"math"
	"math/big"
	"slices"
	"testing"
	"time"

	"github.com/ethereum/go-ethereum/common"
	pb "github.com/zama-ai/sdk/clients/go/v4/internal/gen/zama/sdk/v1beta1"
	"google.golang.org/grpc"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/metadata"
	"google.golang.org/grpc/status"
	"google.golang.org/protobuf/proto"
)

func TestEncryptWire(t *testing.T) {
	requests := make(chan *pb.EncryptRequest, 4)
	handle := bytes.Repeat([]byte{0xab}, 32)
	client := testClient(t, &pb.UnimplementedDaemonServiceServer{}, func(_ context.Context, request any, _ *grpc.UnaryServerInfo, _ grpc.UnaryHandler) (any, error) {
		if req, ok := request.(*pb.EncryptRequest); ok {
			requests <- req
			handles := make([][]byte, len(req.Values))
			for i := range handles {
				handles[i] = handle
			}
			return &pb.EncryptResponse{EncryptedValues: handles, InputProof: []byte{0, 255, 1}}, nil
		}
		return &pb.CreateContextResponse{ContextId: "encrypt"}, nil
	})
	sdk := unsignedSDK(t, client)
	maxU128 := maxUint(128)
	maxU256 := maxUint(256)
	params := EncryptParams{ContractAddress: common.HexToAddress("0x1111111111111111111111111111111111111111"), UserAddress: common.HexToAddress("0x2222222222222222222222222222222222222222")}
	params.Values = []EncryptInput{
		Ebool(false), Ebool(true), Eaddress(params.UserAddress),
		Euint8(math.MaxUint8), Euint16(math.MaxUint16), Euint32(math.MaxUint32), Euint64(math.MaxUint64),
		Euint128(maxU128), Euint256(maxU256), Euint128(big.NewInt(1)), Euint256(new(big.Int)),
	}
	want := []*pb.EncryptInput{
		{Value: &pb.EncryptInput_Ebool{Ebool: false}},
		{Value: &pb.EncryptInput_Ebool{Ebool: true}},
		{Value: &pb.EncryptInput_Eaddress{Eaddress: params.UserAddress.Bytes()}},
		{Value: &pb.EncryptInput_Euint8{Euint8: math.MaxUint8}},
		{Value: &pb.EncryptInput_Euint16{Euint16: math.MaxUint16}},
		{Value: &pb.EncryptInput_Euint32{Euint32: math.MaxUint32}},
		{Value: &pb.EncryptInput_Euint64{Euint64: math.MaxUint64}},
		{Value: &pb.EncryptInput_Euint128{Euint128: bytes.Repeat([]byte{0xff}, 16)}},
		{Value: &pb.EncryptInput_Euint256{Euint256: bytes.Repeat([]byte{0xff}, 32)}},
		{Value: &pb.EncryptInput_Euint128{Euint128: append(make([]byte, 15), 1)}},
		{Value: &pb.EncryptInput_Euint256{Euint256: make([]byte, 32)}},
	}
	result, err := sdk.Encrypt(testContext(t), params, EncryptOptions{})
	if err != nil {
		t.Fatal(err)
	}
	req := <-requests
	if req.TimeoutMs != nil || req.Operation.ContextId != "encrypt" || req.Operation.OperationId == "" || !bytes.Equal(req.ContractAddress, params.ContractAddress.Bytes()) || !bytes.Equal(req.UserAddress, params.UserAddress.Bytes()) {
		t.Fatalf("parameters lost: %v", req)
	}
	if !slices.EqualFunc(req.Values, want, func(a, b *pb.EncryptInput) bool { return proto.Equal(a, b) }) {
		t.Fatalf("input representation lost: %v", req.Values)
	}
	if len(result.EncryptedValues) != len(params.Values) || result.EncryptedValues[0] != common.BytesToHash(handle) || !bytes.Equal(result.InputProof, []byte{0, 255, 1}) {
		t.Fatal("result changed")
	}
	for _, timeout := range []uint32{0, 500} {
		if _, err := sdk.Encrypt(testContext(t), EncryptParams{}, EncryptOptions{TimeoutMS: &timeout}); err != nil {
			t.Fatal(err)
		}
		req = <-requests
		if req.TimeoutMs == nil || *req.TimeoutMs != timeout || len(req.Values) != 0 {
			t.Fatalf("explicit timeout or empty inputs changed: %v", req)
		}
	}
}

func TestEncryptErrorsAndCancellation(t *testing.T) {
	started, cancelled := make(chan struct{}, 1), make(chan struct{}, 1)
	client := testClient(t, &pb.UnimplementedDaemonServiceServer{}, func(ctx context.Context, request any, _ *grpc.UnaryServerInfo, _ grpc.UnaryHandler) (any, error) {
		if req, ok := request.(*pb.EncryptRequest); ok {
			if req.TimeoutMs != nil {
				grpc.SetTrailer(ctx, metadata.Pairs("zama-error-code", "RELAYER_REQUEST_FAILED", "zama-error-retryable", "true", "zama-error-retry-after-seconds", "7"))
				return nil, status.Error(codes.Unavailable, "fixture failure")
			}
			started <- struct{}{}
			<-ctx.Done()
			cancelled <- struct{}{}
			return nil, ctx.Err()
		}
		return &pb.CreateContextResponse{ContextId: "encrypt"}, nil
	})
	sdk := unsignedSDK(t, client)
	timeout := uint32(13)
	_, err := sdk.Encrypt(testContext(t), EncryptParams{}, EncryptOptions{TimeoutMS: &timeout})
	var rpc *RPCError
	if !errors.As(err, &rpc) || rpc.Code != "RELAYER_REQUEST_FAILED" || !rpc.Retryable || rpc.RetryAfterSeconds == nil || *rpc.RetryAfterSeconds != 7 || status.Code(err) != codes.Unavailable {
		t.Fatalf("structured error lost: %#v", err)
	}
	ctx, cancel := context.WithCancel(testContext(t))
	defer cancel()
	done := make(chan error, 1)
	go func() { _, err := sdk.Encrypt(ctx, EncryptParams{}, EncryptOptions{}); done <- err }()
	select {
	case <-started:
	case <-time.After(time.Second):
		t.Fatal("request did not start")
	}
	cancel()
	if err := <-done; status.Code(err) != codes.Canceled {
		t.Fatalf("unexpected cancellation: %v", err)
	}
	select {
	case <-cancelled:
	case <-time.After(time.Second):
		t.Fatal("server not cancelled")
	}
}

func TestEncryptRejectsMalformedHandle(t *testing.T) {
	client := testClient(t, &pb.UnimplementedDaemonServiceServer{}, func(_ context.Context, request any, _ *grpc.UnaryServerInfo, _ grpc.UnaryHandler) (any, error) {
		if _, ok := request.(*pb.EncryptRequest); ok {
			return &pb.EncryptResponse{EncryptedValues: [][]byte{{1}}}, nil
		}
		return &pb.CreateContextResponse{ContextId: "encrypt"}, nil
	})
	if _, err := unsignedSDK(t, client).Encrypt(testContext(t), EncryptParams{Values: []EncryptInput{Ebool(true)}}, EncryptOptions{}); err == nil {
		t.Fatal("malformed handle accepted")
	}
}

func TestEncryptRejectsHandleCountMismatch(t *testing.T) {
	handle := bytes.Repeat([]byte{0xab}, 32)
	client := testClient(t, &pb.UnimplementedDaemonServiceServer{}, func(_ context.Context, request any, _ *grpc.UnaryServerInfo, _ grpc.UnaryHandler) (any, error) {
		if _, ok := request.(*pb.EncryptRequest); ok {
			return &pb.EncryptResponse{EncryptedValues: [][]byte{handle}}, nil
		}
		return &pb.CreateContextResponse{ContextId: "encrypt"}, nil
	})
	params := EncryptParams{Values: []EncryptInput{Ebool(true), Ebool(false)}}
	if _, err := unsignedSDK(t, client).Encrypt(testContext(t), params, EncryptOptions{}); err == nil {
		t.Fatal("handle count mismatch accepted")
	}
}

func TestEncryptRejectsInvalidInputs(t *testing.T) {
	for _, invalid := range []struct {
		name    string
		input   EncryptInput
		message string
	}{
		{"zero value", EncryptInput{}, "encryption input 1: missing value"},
		{"nil euint128", Euint128(nil), "encryption input 1: euint128 value is required"},
		{"nil euint256", Euint256(nil), "encryption input 1: euint256 value is required"},
		{"negative euint128", Euint128(big.NewInt(-1)), "encryption input 1: euint128 value must fit uint128"},
		{"negative euint256", Euint256(big.NewInt(-1)), "encryption input 1: euint256 value must fit uint256"},
		{"euint128 overflow", Euint128(new(big.Int).Lsh(big.NewInt(1), 128)), "encryption input 1: euint128 value must fit uint128"},
		{"euint256 overflow", Euint256(new(big.Int).Lsh(big.NewInt(1), 256)), "encryption input 1: euint256 value must fit uint256"},
	} {
		t.Run(invalid.name, func(t *testing.T) {
			params := EncryptParams{Values: []EncryptInput{Ebool(true), invalid.input}}
			_, err := (&SDKContext{}).Encrypt(context.Background(), params, EncryptOptions{})
			if err == nil || err.Error() != invalid.message {
				t.Fatalf("invalid input accepted or misreported: %v", err)
			}
		})
	}
}
