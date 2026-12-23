package zama

import (
	"bufio"
	"bytes"
	"context"
	"fmt"
	"os"
	"reflect"
	"sync/atomic"
	"testing"
	"time"

	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/signer/core/apitypes"
)

// The daemon reads the FHE type from byte 30; 5 is euint64.
func euint64Handle(filler byte) common.Hash {
	handle := common.BytesToHash(bytes.Repeat([]byte{filler}, 32))
	handle[30] = 5
	return handle
}

func TestExternalStorageAcrossDaemonRestart(t *testing.T) {
	socket := os.Getenv("ZAMA_SDK_DAEMON_STORAGE_TEST_SOCKET")
	if socket == "" {
		t.Skip("set ZAMA_SDK_DAEMON_STORAGE_TEST_SOCKET with the SDK fixture restart harness")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()
	config := NewSDKConfig(31337, "http://localhost")
	config.Storage = ApplicationStorage(NewMemoryStorage())
	config.TransportKeyPairDerivationSecret = TextDerivationSecret("synthetic-restart-secret-0123456789abcdef0123456789abcdef0123456789abcdef")
	var signatures atomic.Int32
	signer := SignerConfig{Account: &WalletAccount{Address: common.BytesToAddress(bytes.Repeat([]byte{0x2b}, 20)), ChainID: 31337}, SignTypedData: func(context.Context, WalletAccount, apitypes.TypedData) ([]byte, error) {
		signatures.Add(1)
		return bytes.Repeat([]byte{0x33}, 65), nil
	}}
	input := EncryptedInput{EncryptedValue: euint64Handle(0xab), ContractAddress: common.BytesToAddress(bytes.Repeat([]byte{0x1a}, 20))}
	decryptOnce := func(handle common.Hash) ClearValue {
		t.Helper()
		client, err := Dial(socket)
		if err != nil {
			t.Fatal(err)
		}
		defer client.Close()
		sdk, err := client.CreateContext(ctx, config, signer)
		if err != nil {
			t.Fatal(err)
		}
		input.EncryptedValue = handle
		values, err := sdk.DecryptValues(ctx, []EncryptedInput{input}, DecryptOptions{})
		if err != nil {
			t.Fatal(err)
		}
		value, found := values[input.EncryptedValue]
		if !found {
			t.Fatal("fixture decryption value missing")
		}
		if err := sdk.Close(ctx); err != nil {
			t.Fatal(err)
		}
		return value
	}
	first := decryptOnce(input.EncryptedValue)
	if signatures.Load() != 1 {
		t.Fatalf("initial signatures=%d, want1", signatures.Load())
	}
	fmt.Println("STORAGE_READY")
	resumed := make(chan error, 1)
	go func() { _, err := bufio.NewReader(os.Stdin).ReadString('\n'); resumed <- err }()
	select {
	case err := <-resumed:
		if err != nil {
			t.Fatal(err)
		}
	case <-ctx.Done():
		t.Fatal("daemon restart harness did not resume")
	}
	second := decryptOnce(euint64Handle(0xcd))
	if !reflect.DeepEqual(first, second) {
		t.Fatalf("decryption changed after restart: %#v %#v", first, second)
	}
	if signatures.Load() != 1 {
		t.Fatalf("native persisted permit was not reused: signatures=%d", signatures.Load())
	}
	fmt.Println("STORAGE_REUSED")
}
