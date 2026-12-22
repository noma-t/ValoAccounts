#[derive(Debug)]
pub enum ShopError {
    Http(reqwest::Error),
    AuthFailed(String),
    ParseError(String),
    StorefrontFailed,
    VersionFetchFailed(String),
    LocalApiFailed(String),
    LocalSessionUnavailable,
    RiotIdNotRegistered,
    AccountMismatch { logged_in: String, expected: String },
}

impl std::fmt::Display for ShopError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Http(e) => write!(f, "HTTP error: {}", e),
            Self::AuthFailed(msg) => write!(f, "Authentication failed: {}", msg),
            Self::ParseError(msg) => write!(f, "Parse error: {}", msg),
            Self::StorefrontFailed => write!(f, "All storefront endpoints failed"),
            Self::VersionFetchFailed(msg) => write!(f, "Version fetch failed: {}", msg),
            Self::LocalApiFailed(msg) => write!(f, "Riot Client API error: {}", msg),
            Self::LocalSessionUnavailable => {
                write!(f, "Riot Client is not logged in. Please log in and try again.")
            }
            Self::RiotIdNotRegistered => write!(
                f,
                "Set the Riot ID and tagline of this account to view its shop while Riot Client is running."
            ),
            Self::AccountMismatch { logged_in, expected } => write!(
                f,
                "Riot Client is logged in as {}, not {}.",
                logged_in, expected
            ),
        }
    }
}

impl std::error::Error for ShopError {}

impl From<reqwest::Error> for ShopError {
    fn from(e: reqwest::Error) -> Self {
        Self::Http(e)
    }
}
