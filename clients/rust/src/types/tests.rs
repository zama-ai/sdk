use super::*;
use generated::clear_value::Value;

fn decode(value: Option<Value>) -> Result<ClearValue> {
    generated::ClearValue { value }.try_into()
}

#[test]
fn decodes_every_wire_arm_at_its_bounds() {
    let mut wide = vec![0; 16];
    wide[0] = 1;
    let mut word = vec![0; 32];
    word[0] = 1;
    for (wire, expected) in [
        (Value::BoolValue(true), ClearValue::Bool(true)),
        (Value::Uint8Value(255), ClearValue::Uint8(u8::MAX)),
        (Value::Uint16Value(65535), ClearValue::Uint16(u16::MAX)),
        (Value::Uint32Value(u32::MAX), ClearValue::Uint32(u32::MAX)),
        (Value::Uint64Value(u64::MAX), ClearValue::Uint64(u64::MAX)),
        (Value::Uint128Value(wide), ClearValue::Uint128(1 << 120)),
        (
            Value::Uint256Value(word),
            ClearValue::Uint256(U256::from(1) << 248),
        ),
        (
            Value::AddressValue(vec![7; 20]),
            ClearValue::Address(Address::repeat_byte(7)),
        ),
        (
            Value::UntypedZero(generated::Empty {}),
            ClearValue::UntypedZero,
        ),
    ] {
        assert_eq!(decode(Some(wire)).unwrap(), expected);
    }
}

#[test]
fn rejects_missing_out_of_range_and_wrong_length_values() {
    for wire in [
        None,
        Some(Value::Uint8Value(256)),
        Some(Value::Uint16Value(65536)),
        Some(Value::Uint128Value(vec![0; 15])),
        Some(Value::Uint128Value(vec![0; 17])),
        Some(Value::Uint256Value(vec![0; 31])),
        Some(Value::Uint256Value(vec![0; 33])),
        Some(Value::AddressValue(vec![0; 19])),
        Some(Value::AddressValue(vec![0; 21])),
    ] {
        let error = decode(wire.clone()).unwrap_err();
        assert_eq!(error.kind(), ErrorKind::Protocol, "{wire:?}");
    }
}

/// Which conversions succeed, in the declaration order of the typed variants.
fn accepted(value: ClearValue) -> [bool; 8] {
    [
        bool::try_from(value).is_ok(),
        u8::try_from(value).is_ok(),
        u16::try_from(value).is_ok(),
        u32::try_from(value).is_ok(),
        u64::try_from(value).is_ok(),
        u128::try_from(value).is_ok(),
        U256::try_from(value).is_ok(),
        Address::try_from(value).is_ok(),
    ]
}

#[test]
fn converts_only_to_the_exact_type() {
    let typed = [
        ClearValue::Bool(true),
        ClearValue::Uint8(1),
        ClearValue::Uint16(1),
        ClearValue::Uint32(1),
        ClearValue::Uint64(1),
        ClearValue::Uint128(1),
        ClearValue::Uint256(U256::from(1)),
        ClearValue::Address(Address::repeat_byte(1)),
    ];
    for (index, value) in typed.into_iter().enumerate() {
        assert_eq!(
            accepted(value),
            std::array::from_fn(|target| target == index),
            "{value:?}"
        );
    }
    assert!(bool::try_from(typed[0]).unwrap());
    assert_eq!(u8::try_from(typed[1]).unwrap(), 1);
    assert_eq!(u16::try_from(typed[2]).unwrap(), 1);
    assert_eq!(u32::try_from(typed[3]).unwrap(), 1);
    assert_eq!(u64::try_from(typed[4]).unwrap(), 1);
    assert_eq!(u128::try_from(typed[5]).unwrap(), 1);
    assert_eq!(U256::try_from(typed[6]).unwrap(), U256::from(1));
    assert_eq!(
        Address::try_from(typed[7]).unwrap(),
        Address::repeat_byte(1)
    );
}

#[test]
fn a_mismatch_names_both_types_without_the_clear_value() {
    let error = u64::try_from(ClearValue::Uint32(123_456)).unwrap_err();
    assert_eq!(error.kind(), ErrorKind::InvalidInput);
    assert_eq!(
        error.to_string(),
        "expected a Uint64 clear value, got Uint32"
    );
}

#[test]
fn untyped_zero_converts_to_the_zero_of_every_type() {
    let zero = ClearValue::UntypedZero;
    assert!(!bool::try_from(zero).unwrap());
    assert_eq!(u8::try_from(zero).unwrap(), 0);
    assert_eq!(u16::try_from(zero).unwrap(), 0);
    assert_eq!(u32::try_from(zero).unwrap(), 0);
    assert_eq!(u64::try_from(zero).unwrap(), 0);
    assert_eq!(u128::try_from(zero).unwrap(), 0);
    assert_eq!(U256::try_from(zero).unwrap(), U256::ZERO);
    assert_eq!(Address::try_from(zero).unwrap(), Address::ZERO);
}
