use crate::{Address, ClientError, ErrorKind, Result, generated};

#[derive(Clone)]
pub enum RelayerAuth {
    BearerToken {
        token: String,
    },
    ApiKeyHeader {
        value: String,
        header: Option<String>,
    },
}
impl std::fmt::Debug for RelayerAuth {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("[REDACTED]")
    }
}
impl RelayerAuth {
    pub fn api_key(value: impl Into<String>) -> Self {
        Self::ApiKeyHeader {
            value: value.into(),
            header: None,
        }
    }
}

#[derive(Clone)]
pub enum KeyVerification {
    /// `KMSGeneration` address, for an Ethereum host chain.
    Contract(String),
    /// For any other host chain: the Ethereum chain holding its `KMSGeneration` contract.
    /// `id` must name an SDK preset; `None` fields inherit it.
    Chain {
        id: u64,
        network: Option<String>,
        kms_generation_contract_address: Option<String>,
    },
}
impl std::fmt::Debug for KeyVerification {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Contract(contract) => f.debug_tuple("Contract").field(contract).finish(),
            Self::Chain {
                id,
                network,
                kms_generation_contract_address,
            } => f
                .debug_struct("Chain")
                .field("id", id)
                .field("network", &network.as_deref().map(url_origin))
                .field(
                    "kms_generation_contract_address",
                    kms_generation_contract_address,
                )
                .finish(),
        }
    }
}

#[derive(Clone)]
pub struct ChainConfig {
    pub provider: Option<crate::ProviderOptions>,
    pub id: u64,
    /// RPC URL; `None` keeps the daemon's preset network for this chain.
    pub network: Option<String>,
    pub auth: Option<RelayerAuth>,
    pub gateway_chain_id: Option<u64>,
    pub relayer_url: Option<String>,
    pub acl_contract_address: Option<String>,
    pub kms_contract_address: Option<String>,
    pub input_verifier_contract_address: Option<String>,
    pub verifying_contract_address_decryption: Option<String>,
    pub verifying_contract_address_input_verification: Option<String>,
    pub protocol_config_contract_address: Option<String>,
    pub registry_address: Option<String>,
    pub executor_address: Option<String>,
    pub key_verification: Option<KeyVerification>,
}
impl std::fmt::Debug for ChainConfig {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let Self {
            provider,
            id,
            network,
            auth,
            gateway_chain_id,
            relayer_url,
            acl_contract_address,
            kms_contract_address,
            input_verifier_contract_address,
            verifying_contract_address_decryption,
            verifying_contract_address_input_verification,
            protocol_config_contract_address,
            registry_address,
            executor_address,
            key_verification,
        } = self;
        f.debug_struct("ChainConfig")
            .field("provider", provider)
            .field("id", id)
            .field("network", &network.as_deref().map(url_origin))
            .field("auth", auth)
            .field("gateway_chain_id", gateway_chain_id)
            .field("relayer_url", &relayer_url.as_deref().map(url_origin))
            .field("acl_contract_address", acl_contract_address)
            .field("kms_contract_address", kms_contract_address)
            .field(
                "input_verifier_contract_address",
                input_verifier_contract_address,
            )
            .field(
                "verifying_contract_address_decryption",
                verifying_contract_address_decryption,
            )
            .field(
                "verifying_contract_address_input_verification",
                verifying_contract_address_input_verification,
            )
            .field(
                "protocol_config_contract_address",
                protocol_config_contract_address,
            )
            .field("registry_address", registry_address)
            .field("executor_address", executor_address)
            .field("key_verification", key_verification)
            .finish()
    }
}

pub(crate) struct Redacted;
impl std::fmt::Debug for Redacted {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("[REDACTED]")
    }
}

/// Keeps only `scheme://host[:port]`: provider URLs carry API keys in paths, queries and userinfo.
pub(crate) fn url_origin(url: &str) -> String {
    let Ok(uri) = url.parse::<http::Uri>() else {
        return "[REDACTED]".into();
    };
    match (uri.scheme_str(), uri.host(), uri.port_u16()) {
        (Some(scheme), Some(host), Some(port)) => format!("{scheme}://{host}:{port}"),
        (Some(scheme), Some(host), None) if !host.is_empty() => format!("{scheme}://{host}"),
        _ => "[REDACTED]".into(),
    }
}

impl ChainConfig {
    pub fn new(id: u64, rpc_url: impl Into<String>) -> Self {
        Self {
            network: Some(rpc_url.into()),
            ..Self::preset(id)
        }
    }
    /// Leaves every field unset so the daemon fills them from its preset for `id`.
    pub fn preset(id: u64) -> Self {
        Self {
            id,
            network: None,
            provider: None,
            auth: None,
            gateway_chain_id: None,
            relayer_url: None,
            acl_contract_address: None,
            kms_contract_address: None,
            input_verifier_contract_address: None,
            verifying_contract_address_decryption: None,
            verifying_contract_address_input_verification: None,
            protocol_config_contract_address: None,
            registry_address: None,
            executor_address: None,
            key_verification: None,
        }
    }
    pub fn with_auth(mut self, auth: RelayerAuth) -> Self {
        self.auth = Some(auth);
        self
    }
}

#[derive(Clone, Debug)]
pub struct SdkConfig {
    pub process_runtime: Option<crate::ProcessRuntime>,
    pub relayers: Option<std::collections::BTreeMap<u64, crate::RelayerConfig>>,
    pub chain_id: u64,
    pub chains: Vec<ChainConfig>,
    pub permit_ttl: Option<u32>,
    pub transport_key_pair_ttl: Option<u32>,
    pub transport_key_pair_scope: Option<String>,
    pub registry_ttl: Option<u32>,
}
impl SdkConfig {
    pub fn new(chain_id: u64, rpc_url: impl Into<String>) -> Self {
        Self::from_chains(chain_id, vec![ChainConfig::new(chain_id, rpc_url)])
    }
    pub fn from_chains(chain_id: u64, chains: Vec<ChainConfig>) -> Self {
        Self {
            chain_id,
            chains,
            process_runtime: None,
            relayers: None,
            permit_ttl: None,
            transport_key_pair_ttl: None,
            transport_key_pair_scope: None,
            registry_ttl: None,
        }
    }
    pub fn with_permit_ttl(mut self, days: u32) -> Self {
        self.permit_ttl = Some(days);
        self
    }
    pub fn with_transport_key_pair_ttl(mut self, seconds: u32) -> Self {
        self.transport_key_pair_ttl = Some(seconds);
        self
    }
    pub fn with_transport_key_pair_scope(mut self, scope: impl Into<String>) -> Self {
        self.transport_key_pair_scope = Some(scope.into());
        self
    }
}

impl From<RelayerAuth> for generated::ChainAuth {
    fn from(auth: RelayerAuth) -> Self {
        use generated::chain_auth::Credential;
        let credential = match auth {
            RelayerAuth::BearerToken { token } => Credential::BearerToken(token),
            RelayerAuth::ApiKeyHeader { value, header } => {
                Credential::ApiKeyHeader(generated::NamedCredential {
                    name: header,
                    value,
                })
            }
        };
        Self {
            credential: Some(credential),
        }
    }
}
impl TryFrom<ChainConfig> for generated::ChainConfig {
    type Error = ClientError;
    fn try_from(chain: ChainConfig) -> Result<Self> {
        fn address(field: &str, value: Option<String>) -> Result<Option<Vec<u8>>> {
            value
                .map(|value| {
                    let address = value.parse::<Address>().map_err(|error| {
                        ClientError::with_source(
                            ErrorKind::InvalidInput,
                            format!("invalid {field}"),
                            error,
                        )
                    })?;
                    Ok(address.to_vec())
                })
                .transpose()
        }
        fn optional_address(field: &str, value: Option<String>) -> Result<Option<Vec<u8>>> {
            match value {
                Some(value) if value.is_empty() => Ok(Some(Vec::new())),
                value => address(field, value),
            }
        }
        Ok(Self {
            id: chain.id,
            network: chain.network,
            auth: chain.auth.map(Into::into),
            gateway_chain_id: chain.gateway_chain_id,
            relayer_url: chain.relayer_url,
            acl_contract_address: address("acl_contract_address", chain.acl_contract_address)?,
            kms_contract_address: address("kms_contract_address", chain.kms_contract_address)?,
            input_verifier_contract_address: address(
                "input_verifier_contract_address",
                chain.input_verifier_contract_address,
            )?,
            verifying_contract_address_decryption: address(
                "verifying_contract_address_decryption",
                chain.verifying_contract_address_decryption,
            )?,
            verifying_contract_address_input_verification: address(
                "verifying_contract_address_input_verification",
                chain.verifying_contract_address_input_verification,
            )?,
            protocol_config_contract_address: address(
                "protocol_config_contract_address",
                chain.protocol_config_contract_address,
            )?,
            registry_address: optional_address("registry_address", chain.registry_address)?,
            executor_address: optional_address("executor_address", chain.executor_address)?,
            key_verification: chain
                .key_verification
                .map(|key_verification| -> Result<generated::KeyVerification> {
                    use generated::key_verification::Target;
                    let target = match key_verification {
                        KeyVerification::Contract(contract) => Target::Contract(
                            address("key_verification.contract", Some(contract))?
                                .unwrap_or_default(),
                        ),
                        KeyVerification::Chain {
                            id,
                            network,
                            kms_generation_contract_address,
                        } => Target::Chain(generated::KeyVerificationChain {
                            id,
                            network,
                            kms_generation_contract_address: address(
                                "key_verification.chain.kms_generation_contract_address",
                                kms_generation_contract_address,
                            )?,
                        }),
                    };
                    Ok(generated::KeyVerification {
                        target: Some(target),
                    })
                })
                .transpose()?,
            provider: chain.provider.map(crate::ProviderOptions::wire),
        })
    }
}
impl TryFrom<SdkConfig> for generated::ContextConfig {
    type Error = ClientError;
    fn try_from(config: SdkConfig) -> Result<Self> {
        Ok(Self {
            chain_id: Some(config.chain_id),
            chains: config
                .chains
                .into_iter()
                .map(TryInto::try_into)
                .collect::<Result<_>>()?,
            permit_ttl: config.permit_ttl,
            transport_key_pair_ttl: config.transport_key_pair_ttl,
            transport_key_pair_scope: config.transport_key_pair_scope,
            registry_ttl: config.registry_ttl,
            process_runtime: config.process_runtime.map(crate::ProcessRuntime::wire),
            relayers: config.relayers.map(|entries| generated::RelayerMap {
                entries: entries
                    .into_iter()
                    .map(|(chain_id, relayer)| (chain_id, relayer.wire()))
                    .collect(),
            }),
        })
    }
}
