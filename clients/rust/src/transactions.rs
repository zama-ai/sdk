use crate::{Address, B256, ClientError, SdkError, U256, WalletAccount, generated, types::word};

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct TransactionResult {
    pub transaction_hash: B256,
    pub logs: Vec<TransactionLog>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct TransactionLog {
    /// Absent when the provider adapter omits the log emitter.
    pub address: Option<Address>,
    pub topics: Vec<B256>,
    pub data: Vec<u8>,
}

pub(crate) fn transaction_log(log: generated::TransactionLog) -> crate::Result<TransactionLog> {
    let address = log
        .address
        .filter(|bytes| !bytes.is_empty())
        .map(|bytes| crate::types::address(&bytes, "invalid log address length"))
        .transpose()?;
    let topics = log
        .topics
        .iter()
        .map(|topic| word(topic, "transaction log topic"))
        .collect::<crate::Result<_>>()?;
    Ok(TransactionLog {
        address,
        topics,
        data: log.data,
    })
}

pub(crate) fn transaction_result(
    transaction: Option<generated::TransactionResult>,
) -> crate::Result<TransactionResult> {
    let transaction =
        transaction.ok_or_else(|| ClientError::protocol("missing transaction result"))?;
    Ok(TransactionResult {
        transaction_hash: word(&transaction.transaction_hash, "transaction hash")?,
        logs: transaction
            .logs
            .into_iter()
            .map(transaction_log)
            .collect::<crate::Result<_>>()?,
    })
}

#[derive(Clone, Debug)]
pub struct ContractWriteRequest {
    pub operation_id: String,
    pub action_id: String,
    pub account: WalletAccount,
    pub address: Address,
    /// Canonical calldata encoded by the SDK; broadcast these bytes unchanged.
    pub data: Vec<u8>,
    pub abi: serde_json::Value,
    pub function_name: String,
    /// SDK bigint arguments are encoded as canonical decimal strings.
    pub args: serde_json::Value,
    pub value: Option<U256>,
    pub gas: Option<u64>,
}
impl ContractWriteRequest {
    pub(crate) fn from_wire(
        operation_id: String,
        action_id: String,
        account: WalletAccount,
        write: generated::ContractWriteRequest,
    ) -> Result<Self, SdkError> {
        let invalid = |detail: &str| SdkError::signing_failed(detail);
        let address = crate::types::address(&write.address, "invalid contract write address")
            .map_err(|_| invalid("invalid contract write address"))?;
        if write.data.len() < 4 {
            return Err(invalid("invalid contract write data"));
        }
        if write.function_name.is_empty() {
            return Err(invalid("invalid contract write function name"));
        }
        let abi =
            json_array(&write.abi_json).ok_or_else(|| invalid("invalid contract write ABI"))?;
        let args =
            json_array(&write.args_json).ok_or_else(|| invalid("invalid contract write args"))?;
        Ok(Self {
            operation_id,
            action_id,
            account,
            address,
            data: write.data,
            abi,
            function_name: write.function_name,
            args,
            value: write
                .value
                .map(|value| word(&value, "transaction value"))
                .transpose()
                .map_err(|_| invalid("invalid transaction value length"))?
                .map(Into::into),
            gas: write.gas,
        })
    }
}
fn json_array(json: &str) -> Option<serde_json::Value> {
    serde_json::from_str::<serde_json::Value>(json)
        .ok()
        .filter(serde_json::Value::is_array)
}

#[cfg(test)]
mod tests;
