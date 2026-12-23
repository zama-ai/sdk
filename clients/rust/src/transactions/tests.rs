use super::*;

fn write(value: Option<Vec<u8>>, gas: Option<u64>) -> generated::ContractWriteRequest {
    generated::ContractWriteRequest {
        address: vec![2; 20],
        data: vec![0; 4],
        abi_json: "[]".into(),
        function_name: "call".into(),
        args_json: "[]".into(),
        value,
        gas,
    }
}

fn decode_write(write: generated::ContractWriteRequest) -> Result<ContractWriteRequest, SdkError> {
    ContractWriteRequest::from_wire(
        "operation".into(),
        "write".into(),
        WalletAccount {
            address: Address::repeat_byte(1),
            chain_id: 1,
        },
        write,
    )
}

fn decode(value: Option<Vec<u8>>, gas: Option<u64>) -> Result<ContractWriteRequest, SdkError> {
    decode_write(write(value, gas))
}

#[test]
fn rejects_malformed_write_fields() {
    type Mutation = fn(&mut generated::ContractWriteRequest);
    let cases: [(Mutation, &str); 9] = [
        (
            |w| w.address = vec![2; 19],
            "invalid contract write address",
        ),
        (|w| w.data = vec![], "invalid contract write data"),
        (|w| w.data = vec![0; 3], "invalid contract write data"),
        (
            |w| w.function_name = String::new(),
            "invalid contract write function name",
        ),
        (|w| w.abi_json = "{}".into(), "invalid contract write ABI"),
        (
            |w| w.abi_json = "not json".into(),
            "invalid contract write ABI",
        ),
        (|w| w.args_json = "{}".into(), "invalid contract write args"),
        (|w| w.args_json = "[".into(), "invalid contract write args"),
        (
            |w| w.args_json = "null".into(),
            "invalid contract write args",
        ),
    ];
    for (mutate, detail) in cases {
        let mut request = write(None, None);
        mutate(&mut request);
        let error = decode_write(request).unwrap_err();
        assert_eq!(error.code, "SIGNING_FAILED");
        assert_eq!(error.message, detail);
    }
}

#[test]
fn decodes_quantities_at_their_bounds_and_keeps_absence_apart_from_zero() {
    let request = decode(Some(vec![0xff; 32]), Some(u64::MAX)).unwrap();
    assert_eq!(request.value, Some(U256::MAX));
    assert_eq!(request.gas, Some(u64::MAX));
    let request = decode(Some(B256::with_last_byte(1).to_vec()), None).unwrap();
    assert_eq!(request.value, Some(U256::from(1)));
    let request = decode(Some(vec![0; 32]), Some(0)).unwrap();
    assert_eq!(request.value, Some(U256::ZERO));
    assert_eq!(request.gas, Some(0));
    let request = decode(None, None).unwrap();
    assert_eq!((request.value, request.gas), (None, None));
}

#[test]
fn rejects_a_transaction_value_of_the_wrong_length() {
    for length in [0, 31, 33] {
        let error = decode(Some(vec![0; length]), None).unwrap_err();
        assert_eq!(error.code, "SIGNING_FAILED");
        assert_eq!(error.message, "invalid transaction value length");
    }
}
