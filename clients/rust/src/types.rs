use crate::{Address, B256, ClientError, ErrorKind, Result, U256, generated};
use std::collections::HashMap;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct WalletAccount {
    pub address: Address,
    pub chain_id: u64,
}
impl From<WalletAccount> for generated::WalletAccount {
    fn from(value: WalletAccount) -> Self {
        Self {
            address: value.address.to_vec(),
            chain_id: value.chain_id,
        }
    }
}
impl TryFrom<generated::WalletAccount> for WalletAccount {
    type Error = ClientError;
    fn try_from(value: generated::WalletAccount) -> Result<Self> {
        Ok(Self {
            address: address(&value.address, "invalid signer account address")?,
            chain_id: value.chain_id,
        })
    }
}
#[derive(Clone, Copy, Debug)]
pub enum SignerConfig {
    Disabled,
    Enabled(Option<WalletAccount>),
}

#[derive(Clone, Copy, Debug)]
pub struct EncryptedInput {
    pub encrypted_value: B256,
    pub contract_address: Address,
}
impl From<EncryptedInput> for generated::EncryptedInput {
    fn from(value: EncryptedInput) -> Self {
        Self {
            encrypted_value: value.encrypted_value.to_vec(),
            contract_address: value.contract_address.to_vec(),
        }
    }
}
/// A decrypted value, tagged with the FHE type of its encrypted value.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ClearValue {
    Bool(bool),
    Uint8(u8),
    Uint16(u16),
    Uint32(u32),
    Uint64(u64),
    Uint128(u128),
    Uint256(U256),
    Address(Address),
    /// The all-zero encrypted value has no FHE type, so this converts to the zero of any type.
    UntypedZero,
}
pub type ClearValues = HashMap<B256, ClearValue>;

impl ClearValue {
    fn type_name(self) -> &'static str {
        match self {
            Self::Bool(_) => "Bool",
            Self::Uint8(_) => "Uint8",
            Self::Uint16(_) => "Uint16",
            Self::Uint32(_) => "Uint32",
            Self::Uint64(_) => "Uint64",
            Self::Uint128(_) => "Uint128",
            Self::Uint256(_) => "Uint256",
            Self::Address(_) => "Address",
            Self::UntypedZero => "UntypedZero",
        }
    }
}

macro_rules! try_from_clear_value {
    ($($variant:ident => $target:ty),* $(,)?) => {$(
        impl TryFrom<ClearValue> for $target {
            type Error = ClientError;
            fn try_from(value: ClearValue) -> Result<Self> {
                match value {
                    ClearValue::$variant(value) => Ok(value),
                    ClearValue::UntypedZero => Ok(Default::default()),
                    other => Err(ClientError::invalid_input(format!(
                        "expected a {} clear value, got {}",
                        stringify!($variant),
                        other.type_name()
                    ))),
                }
            }
        }
    )*};
}
try_from_clear_value!(
    Bool => bool,
    Uint8 => u8,
    Uint16 => u16,
    Uint32 => u32,
    Uint64 => u64,
    Uint128 => u128,
    Uint256 => U256,
    Address => Address,
);

impl TryFrom<generated::ClearValue> for ClearValue {
    type Error = ClientError;
    fn try_from(value: generated::ClearValue) -> Result<Self> {
        use generated::clear_value::Value;
        let out_of_range = |name: &str, error| {
            ClientError::with_source(ErrorKind::Protocol, format!("invalid {name}"), error)
        };
        Ok(match value.value {
            Some(Value::BoolValue(value)) => Self::Bool(value),
            Some(Value::Uint8Value(value)) => Self::Uint8(
                value
                    .try_into()
                    .map_err(|error| out_of_range("uint8 clear value", error))?,
            ),
            Some(Value::Uint16Value(value)) => Self::Uint16(
                value
                    .try_into()
                    .map_err(|error| out_of_range("uint16 clear value", error))?,
            ),
            Some(Value::Uint32Value(value)) => Self::Uint32(value),
            Some(Value::Uint64Value(value)) => Self::Uint64(value),
            Some(Value::Uint128Value(bytes)) => {
                Self::Uint128(u128::from_be_bytes(bytes.try_into().map_err(|_| {
                    ClientError::protocol("invalid uint128 clear value length")
                })?))
            }
            Some(Value::Uint256Value(bytes)) => {
                Self::Uint256(word(&bytes, "uint256 clear value")?.into())
            }
            Some(Value::AddressValue(bytes)) => {
                Self::Address(address(&bytes, "invalid address clear value length")?)
            }
            Some(Value::UntypedZero(_)) => Self::UntypedZero,
            None => return Err(ClientError::protocol("missing or invalid clear value")),
        })
    }
}
pub(crate) fn word(bytes: &[u8], name: &str) -> Result<B256> {
    if bytes.len() != 32 {
        return Err(ClientError::protocol(format!("invalid {name} length")));
    }
    Ok(B256::from_slice(bytes))
}
/// Decodes wire bytes into an address, or bails with `message` when the length is wrong.
/// `Address::from_slice` panics on malformed input, so every wire decode site must go through this.
pub(crate) fn address(bytes: &[u8], message: &str) -> Result<Address> {
    if bytes.len() != 20 {
        return Err(ClientError::protocol(message));
    }
    Ok(Address::from_slice(bytes))
}
pub(crate) fn handle(bytes: &[u8]) -> Result<B256> {
    word(bytes, "encrypted handle")
}
pub(crate) fn clear_values(entries: Vec<generated::ClearEntry>) -> Result<ClearValues> {
    let mut values = HashMap::new();
    for entry in entries {
        let key = handle(&entry.encrypted_value)?;
        let value = entry
            .value
            .ok_or_else(|| ClientError::protocol("missing clear value"))?
            .try_into()?;
        if values.insert(key, value).is_some() {
            return Err(ClientError::protocol("duplicate clear value handle"));
        }
    }
    Ok(values)
}

#[cfg(test)]
mod tests;
