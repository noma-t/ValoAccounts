//! Client for the local HTTPS API exposed by a running Riot Client.
//!
//! The port and password are read from the lockfile that Riot Client writes at
//! startup. Tokens come from the live Riot Client session, so the session
//! persisted in RiotGamesPrivateSettings.yaml is neither used nor rotated.

use std::path::{Path, PathBuf};
use std::time::Duration;

use serde::de::DeserializeOwned;
use serde::Deserialize;

use super::error::ShopError;

const LOCAL_API_USER: &str = "riot";
const ENTITLEMENTS_PATH: &str = "/entitlements/v1/token";
const USERINFO_PATH: &str = "/riot-client-auth/v1/userinfo";

/// Tokens of the session that is currently logged in to Riot Client.
#[derive(Deserialize)]
pub(super) struct LocalSession {
    #[serde(rename = "accessToken")]
    pub(super) access_token: String,
    #[serde(rename = "token")]
    pub(super) entitlements_token: String,
    #[serde(rename = "subject")]
    pub(super) puuid: String,
}

#[derive(Deserialize)]
struct LocalUserInfo {
    acct: RiotAccount,
}

#[derive(Deserialize)]
struct RiotAccount {
    game_name: String,
    tag_line: String,
}

impl RiotAccount {
    /// Riot IDs are case-insensitive.
    fn matches(&self, riot_id: &str, tagline: &str) -> bool {
        self.game_name.trim().to_lowercase() == riot_id.trim().to_lowercase()
            && self.tag_line.trim().to_lowercase() == tagline.trim().to_lowercase()
    }
}

#[derive(PartialEq)]
struct Lockfile {
    port: u16,
    password: String,
}

/// Parse `name:pid:port:password:protocol`.
fn parse_lockfile(content: &str) -> Option<Lockfile> {
    let fields: Vec<&str> = content.trim().split(':').collect();
    match fields.as_slice() {
        [_name, _pid, port, password, _protocol] if !password.is_empty() => Some(Lockfile {
            port: port.parse().ok()?,
            password: password.to_string(),
        }),
        _ => None,
    }
}

fn lockfile_path() -> Result<PathBuf, ShopError> {
    let local_app_data = std::env::var("LOCALAPPDATA").map_err(|_| {
        ShopError::LocalApiFailed("LOCALAPPDATA environment variable not found".to_string())
    })?;
    Ok(Path::new(&local_app_data)
        .join("Riot Games")
        .join("Riot Client")
        .join("Config")
        .join("lockfile"))
}

struct LocalClient {
    lockfile: Lockfile,
    client: reqwest::Client,
}

impl LocalClient {
    fn connect() -> Result<Self, ShopError> {
        let path = lockfile_path()?;
        let content = std::fs::read_to_string(&path).map_err(|e| {
            log::warn!("local_client: failed to read {}: {}", path.display(), e);
            ShopError::LocalApiFailed("Riot Client is not running".to_string())
        })?;
        let lockfile = parse_lockfile(&content)
            .ok_or_else(|| ShopError::LocalApiFailed("unexpected lockfile format".to_string()))?;

        // Riot Client serves a self-signed certificate. This client only ever
        // connects to 127.0.0.1, and never through a proxy.
        let client = reqwest::Client::builder()
            .danger_accept_invalid_certs(true)
            .no_proxy()
            .redirect(reqwest::redirect::Policy::none())
            .timeout(Duration::from_secs(5))
            .build()?;

        Ok(Self { lockfile, client })
    }

    async fn get<T: DeserializeOwned>(&self, path: &str) -> Result<T, ShopError> {
        let resp = self
            .client
            .get(format!("https://127.0.0.1:{}{}", self.lockfile.port, path))
            .basic_auth(LOCAL_API_USER, Some(&self.lockfile.password))
            .send()
            .await
            .map_err(|e| {
                log::warn!("local_client: {} request failed: {}", path, e);
                ShopError::LocalApiFailed("could not connect to Riot Client".to_string())
            })?;

        let status = resp.status();
        if !status.is_success() {
            log::warn!("local_client: {} returned {}", path, status);
            return Err(ShopError::LocalSessionUnavailable);
        }

        resp.json().await.map_err(|e| {
            log::warn!("local_client: {} returned an unexpected body: {}", path, e);
            ShopError::LocalSessionUnavailable
        })
    }
}

/// Get the tokens of the live Riot Client session.
///
/// Fails when nobody is logged in, or when the logged-in Riot ID differs from
/// `riot_id`#`tagline`, so another account's shop is never shown or cached.
pub(super) async fn fetch_local_session(
    riot_id: &str,
    tagline: &str,
) -> Result<LocalSession, ShopError> {
    if riot_id.trim().is_empty() || tagline.trim().is_empty() {
        return Err(ShopError::RiotIdNotRegistered);
    }

    let local = LocalClient::connect()?;
    let session: LocalSession = local.get(ENTITLEMENTS_PATH).await?;
    let user: LocalUserInfo = local.get(USERINFO_PATH).await?;

    if !user.acct.matches(riot_id, tagline) {
        return Err(ShopError::AccountMismatch {
            logged_in: format!("{}#{}", user.acct.game_name, user.acct.tag_line),
            expected: format!("{}#{}", riot_id, tagline),
        });
    }

    Ok(session)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_lockfile() {
        let lockfile = parse_lockfile("Riot Client:18384:62842:secret:https\n").unwrap();
        assert_eq!(lockfile.port, 62842);
        assert_eq!(lockfile.password, "secret");
    }

    #[test]
    fn test_parse_lockfile_rejects_malformed_content() {
        for content in [
            "",
            "Riot Client:1:62842:secret",
            "Riot Client:1:not-a-port:secret:https",
            "Riot Client:1:70000:secret:https",
            "Riot Client:1:62842::https",
        ] {
            assert!(parse_lockfile(content).is_none(), "content {:?}", content);
        }
    }

    #[test]
    fn test_riot_account_matches() {
        let acct = RiotAccount {
            game_name: "Player One".to_string(),
            tag_line: "JP1".to_string(),
        };
        assert!(acct.matches("Player One", "JP1"));
        assert!(acct.matches(" player one ", "jp1"));
        assert!(!acct.matches("Player One", "JP2"));
        assert!(!acct.matches("Player Two", "JP1"));
        assert!(!acct.matches("", ""));
    }

    #[tokio::test]
    async fn test_fetch_local_session_requires_registered_riot_id() {
        for (riot_id, tagline) in [("", "JP1"), ("Player One", ""), ("Player One", " ")] {
            let result = fetch_local_session(riot_id, tagline).await;
            assert!(matches!(result, Err(ShopError::RiotIdNotRegistered)));
        }
    }

    #[test]
    fn test_deserialize_local_session() {
        let session: LocalSession = serde_json::from_value(serde_json::json!({
            "accessToken": "at",
            "entitlements": [],
            "issuer": "https://entitlements.auth.riotgames.com",
            "subject": "puuid-1",
            "token": "ent"
        }))
        .unwrap();
        assert_eq!(session.access_token, "at");
        assert_eq!(session.entitlements_token, "ent");
        assert_eq!(session.puuid, "puuid-1");
    }
}
