package zama

import (
	"bytes"
	"context"
	"errors"
	"math"
	"math/big"
	"sync/atomic"
	"testing"
	"time"

	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/signer/core/apitypes"
	pb "github.com/zama-ai/sdk/clients/go/v4/internal/gen/zama/sdk/v1beta1"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

func transactionWire() *pb.ContractWriteRequest {
	return &pb.ContractWriteRequest{Address: common.Address{4}.Bytes(), Data: []byte{1, 2, 3, 4}, AbiJson: `[{"type":"function","name":"transfer"}]`, FunctionName: "transfer", ArgsJson: `["9007199254740993"]`}
}

func TestContractWritePreservesPresenceAndRejectsMalformedPayload(t *testing.T) {
	zero, large := uint64(0), big.NewInt(9007199254740993)
	wire := transactionWire()
	wire.Value, wire.Gas = large.FillBytes(make([]byte, 32)), &zero
	action := &pb.SignerAction{OperationId: "operation", ActionId: "action", Account: &pb.WalletAccount{Address: common.Address{1}.Bytes(), ChainId: 1}, Request: &pb.SignerAction_ContractWrite{ContractWrite: wire}}
	calls := 0
	config := SignerConfig{WriteContract: func(_ context.Context, r ContractWriteRequest) (common.Hash, error) {
		calls++
		if r.OperationID != "operation" || r.ActionID != "action" || r.Account.ChainID != 1 || r.Value.Cmp(large) != 0 || r.Gas == nil || *r.Gas != 0 || string(r.Args) != `["9007199254740993"]` {
			t.Fatal("transaction payload changed")
		}
		return common.Hash{9}, nil
	}}
	reply := new(pb.SignerReply)
	if err := invokeSigner(t.Context(), action, config, reply, nil); err != nil || common.BytesToHash(reply.GetTransactionHash()) != (common.Hash{9}) {
		t.Fatalf("transaction failed: %v", err)
	}
	wire.Value, wire.Gas = nil, nil
	request, err := contractWriteRequest("operation", "action", WalletAccount{}, wire)
	if err != nil || request.Value != nil || request.Gas != nil {
		t.Fatal("omission lost")
	}
	wire.Value = make([]byte, 32)
	request, err = contractWriteRequest("operation", "action", WalletAccount{}, wire)
	if err != nil || request.Value == nil || request.Value.Sign() != 0 || request.Gas != nil {
		t.Fatalf("explicit zero value lost: %v", err)
	}
	wire.Value = []byte{1}
	if invokeSigner(t.Context(), action, config, new(pb.SignerReply), nil) == nil || calls != 1 {
		t.Fatal("malformed amount reached wallet")
	}
	wire.Value = nil
	if invokeSigner(t.Context(), action, SignerConfig{SignTypedData: config.SignTypedData}, new(pb.SignerReply), nil) == nil || calls != 1 {
		t.Fatal("write reached a typed-data-only signer")
	}
	action.Request = nil
	if invokeSigner(t.Context(), action, config, new(pb.SignerReply), nil) == nil || calls != 1 {
		t.Fatal("empty action reached wallet")
	}
}

func TestTransactionChannelCorrelationRejectionAndDuplicates(t *testing.T) {
	server := newSigningServer()
	server.contractWrite = transactionWire()
	server.duplicateActions = true
	server.staleReply = true
	client := testClient(t, server, nil)
	var calls atomic.Int32
	sdk, err := client.CreateContext(testContext(t), SDKConfig{}, SignerConfig{Account: &WalletAccount{Address: common.Address{1}, ChainID: 1}, WriteContract: func(_ context.Context, r ContractWriteRequest) (common.Hash, error) {
		calls.Add(1)
		if r.OperationID == "1" {
			return common.Hash{}, ErrSigningRejected
		}
		return common.Hash{42}, nil
	}})
	if err != nil {
		t.Fatal(err)
	}
	defer sdk.Close(testContext(t))
	_, err = decrypt(sdk, testContext(t))
	var details *RPCError
	if !errors.As(err, &details) || details.Code != "SIGNING_REJECTED" {
		t.Fatalf("rejection lost: %v", err)
	}
	result, err := decrypt(sdk, testContext(t))
	if err != nil || decrypted(t, result) != 42 || calls.Load() != 2 {
		t.Fatalf("misrouted/replayed write: %v calls=%d", err, calls.Load())
	}
}

func TestTransactionChannelCancellationAndLossAfterSubmission(t *testing.T) {
	for _, disconnect := range []bool{false, true} {
		t.Run(map[bool]string{false: "cancel", true: "disconnect"}[disconnect], func(t *testing.T) {
			server := newSigningServer()
			server.contractWrite = transactionWire()
			client := testClient(t, server, nil)
			started, stopped := make(chan struct{}), make(chan struct{})
			var broadcasts atomic.Int32
			sdk, err := client.CreateContext(testContext(t), SDKConfig{}, SignerConfig{Account: &WalletAccount{Address: common.Address{1}, ChainID: 1}, WriteContract: func(ctx context.Context, _ ContractWriteRequest) (common.Hash, error) {
				broadcasts.Add(1)
				close(started)
				<-ctx.Done()
				close(stopped)
				return common.Hash{42}, nil
			}})
			if err != nil {
				t.Fatal(err)
			}
			defer sdk.Close(testContext(t))
			ctx, cancel := context.WithCancel(testContext(t))
			defer cancel()
			done := make(chan error, 1)
			go func() { _, err := decrypt(sdk, ctx); done <- err }()
			select {
			case <-started:
			case <-time.After(time.Second):
				t.Fatal("write not started")
			}
			if disconnect {
				server.disconnect(sdk.id)
			} else {
				cancel()
			}
			select {
			case err := <-done:
				if err == nil {
					t.Fatal("lost callback succeeded")
				}
			case <-time.After(time.Second):
				t.Fatal("operation hung")
			}
			select {
			case <-stopped:
			case <-time.After(time.Second):
				t.Fatal("callback was not cancelled")
			}
			if broadcasts.Load() != 1 {
				t.Fatal("transaction replayed")
			}
		})
	}
}

func TestSignerLossKeepsDaemonOutcome(t *testing.T) {
	server := newSigningServer()
	server.contractWrite = transactionWire()
	server.holdLostWrite = make(chan struct{})
	client := testClient(t, server, nil)
	started := make(chan struct{})
	sdk, err := client.CreateContext(testContext(t), SDKConfig{}, SignerConfig{Account: &WalletAccount{Address: common.Address{1}, ChainID: 1}, WriteContract: func(ctx context.Context, _ ContractWriteRequest) (common.Hash, error) {
		close(started)
		<-ctx.Done()
		return common.Hash{}, ctx.Err()
	}})
	if err != nil {
		t.Fatal(err)
	}
	defer sdk.Close(testContext(t))
	done := make(chan error, 1)
	go func() { _, err := decrypt(sdk, testContext(t)); done <- err }()
	select {
	case <-started:
	case <-time.After(time.Second):
		t.Fatal("write not started")
	}
	server.disconnect(sdk.id)
	if err := sdk.WaitChannelFailure(testContext(t), SignerChannel); err == nil {
		t.Fatal("expected callback failure")
	}
	close(server.holdLostWrite)
	select {
	case err := <-done:
		var rpc *RPCError
		if !IsOutcomeUnknown(err) || !errors.As(err, &rpc) || rpc.Retryable || rpc.Message != lostWriteMessage {
			t.Fatalf("daemon outcome lost: %v", err)
		}
	case <-time.After(time.Second):
		t.Fatal("operation hung")
	}
}

func TestConnectionLossAfterWriteReportsOutcomeUnknown(t *testing.T) {
	server := newSigningServer()
	server.contractWrite = transactionWire()
	client, daemon := testClientServer(t, server, nil)
	started := make(chan struct{})
	sdk, err := client.CreateContext(testContext(t), SDKConfig{}, SignerConfig{Account: &WalletAccount{Address: common.Address{1}, ChainID: 1}, WriteContract: func(ctx context.Context, _ ContractWriteRequest) (common.Hash, error) {
		close(started)
		<-ctx.Done()
		return common.Hash{}, ctx.Err()
	}})
	if err != nil {
		t.Fatal(err)
	}
	done := make(chan error, 1)
	go func() { _, err := decrypt(sdk, testContext(t)); done <- err }()
	select {
	case <-started:
	case <-time.After(time.Second):
		t.Fatal("write not started")
	}
	daemon.Stop()
	select {
	case err := <-done:
		var rpc *RPCError
		if !IsOutcomeUnknown(err) || !errors.As(err, &rpc) || rpc.Retryable || status.Code(err) != codes.Unavailable {
			t.Fatalf("lost write misreported: %v", err)
		}
	case <-time.After(time.Second):
		t.Fatal("operation hung")
	}
}

func TestConnectionLossBeforeWriteReportsNoOutcome(t *testing.T) {
	client, daemon := testClientServer(t, newSigningServer(), nil)
	started := make(chan struct{})
	sdk, err := client.CreateContext(testContext(t), SDKConfig{}, SignerConfig{Account: &WalletAccount{Address: common.Address{1}, ChainID: 1}, SignTypedData: func(ctx context.Context, _ WalletAccount, _ apitypes.TypedData) ([]byte, error) {
		close(started)
		<-ctx.Done()
		return nil, ctx.Err()
	}})
	if err != nil {
		t.Fatal(err)
	}
	done := make(chan error, 1)
	go func() { _, err := decrypt(sdk, testContext(t)); done <- err }()
	select {
	case <-started:
	case <-time.After(time.Second):
		t.Fatal("signing not started")
	}
	daemon.Stop()
	select {
	case err := <-done:
		var rpc *RPCError
		if err == nil || (errors.As(err, &rpc) && rpc.Code != "") {
			t.Fatalf("connection loss misreported: %v", err)
		}
	case <-time.After(time.Second):
		t.Fatal("operation hung")
	}
}

func TestConcurrentTransactionCallbacksRemainCorrelated(t *testing.T) {
	server := newSigningServer()
	server.contractWrite = transactionWire()
	client := testClient(t, server, nil)
	started, release := make(chan struct{}), make(chan struct{})
	sdk, err := client.CreateContext(testContext(t), SDKConfig{}, SignerConfig{Account: &WalletAccount{Address: common.Address{1}, ChainID: 1}, WriteContract: func(ctx context.Context, request ContractWriteRequest) (common.Hash, error) {
		if request.OperationID == "1" {
			close(started)
			select {
			case <-release:
				return common.Hash{11}, nil
			case <-ctx.Done():
				return common.Hash{}, ctx.Err()
			}
		}
		return common.Hash{22}, nil
	}})
	if err != nil {
		t.Fatal(err)
	}
	defer sdk.Close(testContext(t))
	done := make(chan error, 1)
	go func() {
		result, err := decrypt(sdk, testContext(t))
		if err == nil {
			var value uint8
			if value, err = result[common.Hash{}].Uint8(); err == nil && value != 11 {
				err = errors.New("first transaction hash misrouted")
			}
		}
		done <- err
	}()
	select {
	case <-started:
	case <-time.After(time.Second):
		t.Fatal("first transaction not started")
	}
	result, err := decrypt(sdk, testContext(t))
	if err != nil || decrypted(t, result) != 22 {
		t.Fatalf("second transaction blocked/misrouted: %v", err)
	}
	close(release)
	select {
	case err := <-done:
		if err != nil {
			t.Fatal(err)
		}
	case <-time.After(time.Second):
		t.Fatal("first transaction did not finish")
	}
}

func TestConnectionLossAfterRevertReportsNoOutcome(t *testing.T) {
	server := newSigningServer()
	server.contractWrite = transactionWire()
	server.holdAfterRevert = make(chan struct{})
	client, daemon := testClientServer(t, server, nil)
	sdk, err := client.CreateContext(testContext(t), SDKConfig{}, SignerConfig{Account: &WalletAccount{Address: common.Address{1}, ChainID: 1}, WriteContract: func(context.Context, ContractWriteRequest) (common.Hash, error) {
		return common.Hash{}, &ExecutionRevertError{Cause: errors.New("execution reverted")}
	}})
	if err != nil {
		t.Fatal(err)
	}
	done := make(chan error, 1)
	go func() { _, err := decrypt(sdk, testContext(t)); done <- err }()
	select {
	case <-server.holdAfterRevert:
	case <-time.After(time.Second):
		t.Fatal("revert not received")
	}
	daemon.Stop()
	select {
	case err := <-done:
		var rpc *RPCError
		if err == nil || (errors.As(err, &rpc) && rpc.Code == "TRANSACTION_OUTCOME_UNKNOWN") {
			t.Fatalf("reverted write misreported: %v", err)
		}
	case <-time.After(time.Second):
		t.Fatal("operation hung")
	}
}

func TestConnectionLossAfterMalformedWriteReportsNoOutcome(t *testing.T) {
	server := newSigningServer()
	server.contractWrite = transactionWire()
	server.contractWrite.Value = []byte{1}
	server.holdAfterError = make(chan struct{})
	client, daemon := testClientServer(t, server, nil)
	var calls atomic.Int32
	sdk, err := client.CreateContext(testContext(t), SDKConfig{}, SignerConfig{Account: &WalletAccount{Address: common.Address{1}, ChainID: 1}, WriteContract: func(context.Context, ContractWriteRequest) (common.Hash, error) {
		calls.Add(1)
		return common.Hash{42}, nil
	}})
	if err != nil {
		t.Fatal(err)
	}
	done := make(chan error, 1)
	go func() { _, err := decrypt(sdk, testContext(t)); done <- err }()
	select {
	case <-server.holdAfterError:
	case <-time.After(time.Second):
		t.Fatal("decode failure not received")
	}
	daemon.Stop()
	select {
	case err := <-done:
		var rpc *RPCError
		if err == nil || (errors.As(err, &rpc) && rpc.Code == "TRANSACTION_OUTCOME_UNKNOWN") || calls.Load() != 0 {
			t.Fatalf("undecodable write misreported: %v calls=%d", err, calls.Load())
		}
	case <-time.After(time.Second):
		t.Fatal("operation hung")
	}
}

func TestTransactionChannelReportsExecutionRevert(t *testing.T) {
	server := newSigningServer()
	server.contractWrite = transactionWire()
	client := testClient(t, server, nil)
	revertErr := &ExecutionRevertError{Data: []byte{0xde, 0xad}, Cause: errors.New("execution reverted: AlreadyDelegatedOrRevokedInSameBlock()")}
	sdk, err := client.CreateContext(testContext(t), SDKConfig{}, SignerConfig{Account: &WalletAccount{Address: common.Address{1}, ChainID: 1}, WriteContract: func(context.Context, ContractWriteRequest) (common.Hash, error) {
		return common.Hash{}, revertErr
	}})
	if err != nil {
		t.Fatal(err)
	}
	defer sdk.Close(testContext(t))
	if _, err := decrypt(sdk, testContext(t)); err == nil {
		t.Fatal("reverted write succeeded")
	}
	server.mu.Lock()
	revert := server.capturedRevert
	server.mu.Unlock()
	if revert == nil {
		t.Fatal("execution_revert reply not sent")
	}
	if !bytes.Equal(revert.Data, revertErr.Data) {
		t.Fatalf("revert data lost over the wire: %x", revert.Data)
	}
	if revert.Message != revertErr.Error() {
		t.Fatalf("revert message lost: %q", revert.Message)
	}
}

func TestTransactionChannelStillReportsSigningFailedForPlainErrors(t *testing.T) {
	server := newSigningServer()
	server.contractWrite = transactionWire()
	client := testClient(t, server, nil)
	sdk, err := client.CreateContext(testContext(t), SDKConfig{}, SignerConfig{Account: &WalletAccount{Address: common.Address{1}, ChainID: 1}, WriteContract: func(context.Context, ContractWriteRequest) (common.Hash, error) {
		return common.Hash{}, errors.New("wallet locked")
	}})
	if err != nil {
		t.Fatal(err)
	}
	defer sdk.Close(testContext(t))
	_, err = decrypt(sdk, testContext(t))
	var details *RPCError
	if !errors.As(err, &details) || details.Code != "SIGNING_FAILED" {
		t.Fatalf("plain callback error misreported: %v", err)
	}
	server.mu.Lock()
	revert := server.capturedRevert
	server.mu.Unlock()
	if revert != nil {
		t.Fatal("plain error misreported as execution revert")
	}
}

func TestContractWriteQuantityBounds(t *testing.T) {
	maxValue := maxUint(256)
	maxGas := uint64(math.MaxUint64)
	wire := transactionWire()
	wire.Value, wire.Gas = maxValue.FillBytes(make([]byte, 32)), &maxGas
	request, err := contractWriteRequest("operation", "action", WalletAccount{}, wire)
	if err != nil || request.Value.Cmp(maxValue) != 0 || request.Gas == nil || *request.Gas != maxGas {
		t.Fatalf("max quantities changed: %v", err)
	}
	for _, length := range []int{0, 31, 33} {
		wire.Value = make([]byte, length)
		if _, err := contractWriteRequest("operation", "action", WalletAccount{}, wire); err == nil || err.Error() != "invalid transaction value length" {
			t.Fatalf("%d byte value accepted or misreported: %v", length, err)
		}
	}
}

func TestContractWriteRejectsMalformedFields(t *testing.T) {
	for _, test := range []struct {
		name    string
		mutate  func(*pb.ContractWriteRequest)
		message string
	}{
		{"short address", func(w *pb.ContractWriteRequest) { w.Address = w.Address[:19] }, "invalid contract write address"},
		{"short data", func(w *pb.ContractWriteRequest) { w.Data = []byte{1, 2, 3} }, "invalid contract write data"},
		{"empty function name", func(w *pb.ContractWriteRequest) { w.FunctionName = "" }, "invalid contract write function name"},
		{"malformed ABI", func(w *pb.ContractWriteRequest) { w.AbiJson = `[{"type"` }, "invalid contract write ABI"},
		{"object ABI", func(w *pb.ContractWriteRequest) { w.AbiJson = `{"type":"function"}` }, "invalid contract write ABI"},
		{"null ABI", func(w *pb.ContractWriteRequest) { w.AbiJson = `null` }, "invalid contract write ABI"},
		{"malformed args", func(w *pb.ContractWriteRequest) { w.ArgsJson = `["1"` }, "invalid contract write args"},
		{"scalar args", func(w *pb.ContractWriteRequest) { w.ArgsJson = `"1"` }, "invalid contract write args"},
		{"empty args", func(w *pb.ContractWriteRequest) { w.ArgsJson = `` }, "invalid contract write args"},
	} {
		t.Run(test.name, func(t *testing.T) {
			wire := transactionWire()
			test.mutate(wire)
			if _, err := contractWriteRequest("operation", "action", WalletAccount{}, wire); err == nil || err.Error() != test.message {
				t.Fatalf("got %v, want %q", err, test.message)
			}
		})
	}
	if _, err := contractWriteRequest("operation", "action", WalletAccount{}, nil); err == nil || err.Error() != "invalid contract write payload" {
		t.Fatalf("nil payload misreported: %v", err)
	}
	wire := transactionWire()
	wire.ArgsJson = `[]`
	if _, err := contractWriteRequest("operation", "action", WalletAccount{}, wire); err != nil {
		t.Fatalf("empty argument list rejected: %v", err)
	}
}

func TestPanickingContractWriteReportsUnknownOutcome(t *testing.T) {
	server := newSigningServer()
	server.contractWrite = transactionWire()
	client := testClient(t, server, nil)
	var calls atomic.Int32
	sdk, err := client.CreateContext(testContext(t), SDKConfig{}, SignerConfig{Account: &WalletAccount{Address: common.Address{1}, ChainID: 1}, WriteContract: func(context.Context, ContractWriteRequest) (common.Hash, error) {
		if calls.Add(1) == 1 {
			panic("panic-marker-secret")
		}
		return common.Hash{42}, nil
	}})
	if err != nil {
		t.Fatal(err)
	}
	defer sdk.Close(testContext(t))
	_, err = decrypt(sdk, testContext(t))
	var details *RPCError
	if !errors.As(err, &details) || details.Code != "TRANSACTION_OUTCOME_UNKNOWN" || details.Message != "wallet adapter panicked during contract write" {
		t.Fatalf("write panic misreported: %v", err)
	}
	result, err := decrypt(sdk, testContext(t))
	if err != nil || decrypted(t, result) != 42 {
		t.Fatalf("signer channel did not survive the panic: %v", err)
	}
}

func TestPanickingContractWriteStaysPending(t *testing.T) {
	op := &operationState{ctx: t.Context(), cancel: func() {}, actions: make(map[string]context.CancelFunc), seenActions: make(map[string]struct{})}
	sdk := &SDKContext{operations: map[string]*operationState{"operation": op}}
	action := &pb.SignerAction{OperationId: "operation", ActionId: "action", Account: &pb.WalletAccount{Address: common.Address{1}.Bytes(), ChainId: 1}, Request: &pb.SignerAction_ContractWrite{ContractWrite: transactionWire()}}
	replies := make(chan *pb.SignerReply, 1)
	sdk.dispatchSignerAction(action, SignerConfig{WriteContract: func(context.Context, ContractWriteRequest) (common.Hash, error) {
		panic("panic-marker-secret")
	}}, func(reply *pb.SignerReply) { replies <- reply })
	select {
	case reply := <-replies:
		if reply.GetError().GetCode() != "TRANSACTION_OUTCOME_UNKNOWN" || reply.GetError().GetRetryable() || reply.GetError().GetMessage() != "wallet adapter panicked during contract write" {
			t.Fatalf("write panic misreported: %v", reply)
		}
	case <-time.After(time.Second):
		t.Fatal("no reply to the panicked write")
	}
	sdk.mu.Lock()
	defer sdk.mu.Unlock()
	if op.pendingWrites != 1 {
		t.Fatalf("panicked write no longer counted as possibly broadcast: %d", op.pendingWrites)
	}
}

func TestCancelledPanickingWriteSendsNoReply(t *testing.T) {
	opctx, cancelOp := context.WithCancel(t.Context())
	op := &operationState{ctx: opctx, cancel: cancelOp, actions: make(map[string]context.CancelFunc), seenActions: make(map[string]struct{})}
	sdk := &SDKContext{operations: map[string]*operationState{"operation": op}}
	action := &pb.SignerAction{OperationId: "operation", ActionId: "action", Account: &pb.WalletAccount{Address: common.Address{1}.Bytes(), ChainId: 1}, Request: &pb.SignerAction_ContractWrite{ContractWrite: transactionWire()}}
	replies := make(chan *pb.SignerReply, 1)
	finished := make(chan struct{})
	sdk.dispatchSignerAction(action, SignerConfig{WriteContract: func(ctx context.Context, _ ContractWriteRequest) (common.Hash, error) {
		defer close(finished)
		cancelOp()
		<-ctx.Done()
		panic("panic-marker-secret")
	}}, func(reply *pb.SignerReply) { replies <- reply })
	select {
	case <-finished:
	case <-time.After(time.Second):
		t.Fatal("write not cancelled")
	}
	select {
	case reply := <-replies:
		t.Fatalf("cancelled write replied: %v", reply)
	case <-time.After(50 * time.Millisecond):
	}
}
