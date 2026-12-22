use super::cookies::save_account_cookies;

const NO_SESSION_MESSAGE: &str = "No session found. Please log in with Riot Client first.";

/// The running Riot Client only holds the session of the active account.
fn should_use_local_api(
    account_id: i64,
    active_account_id: Option<i64>,
    client_running: bool,
) -> bool {
    client_running && active_account_id == Some(account_id)
}

/// Fetch the daily shop and night market.
///
/// When `force` is `false` a valid cached result is returned without hitting
/// the API.  When `force` is `true` the cache is bypassed and the API is
/// always called (used by the manual refresh button).
///
/// While Riot Client or Valorant is running, the active account is fetched
/// through the Riot Client local API. Using its persisted session instead could
/// rotate the refresh token that the running Riot Client holds. Every other
/// case uses `cookies`, the account's persisted session.
#[tauri::command]
pub async fn get_shop(
    account_id: i64,
    cookies: Option<crate::shop::RiotCookies>,
    force: bool,
) -> Result<crate::shop::Storefront, String> {
    log::debug!(
        "get_shop: called for account {} (force={})",
        account_id,
        force
    );

    // The Region setting is only a shard fallback, so a settings read failure is
    // non-fatal unless a running client makes the active account matter.
    let settings = crate::db::get_settings();
    let client_running =
        crate::process::check_riot_client_running() || crate::process::check_valorant_running();
    let active_account_id = match &settings {
        Ok(s) => s.active_account_id,
        Err(e) if client_running => return Err(format!("Failed to read settings: {}", e)),
        Err(_) => None,
    };
    let use_local_api = should_use_local_api(account_id, active_account_id, client_running);

    if !use_local_api && cookies.is_none() {
        return Err(NO_SESSION_MESSAGE.to_string());
    }

    if !force {
        if let Some(cached) = crate::shop::load_cached_storefront(account_id) {
            log::debug!(
                "get_shop: returning cached storefront for account {}",
                account_id
            );
            return Ok(cached);
        }
    } else {
        log::debug!(
            "get_shop: force refresh, skipping cache for account {}",
            account_id
        );
    }

    let region_setting = match settings {
        Ok(settings) => settings.region,
        Err(e) => {
            log::warn!("get_shop: failed to read Region setting: {}", e);
            None
        }
    };

    if use_local_api {
        log::info!(
            "get_shop: fetching storefront for account {} via the Riot Client local API",
            account_id
        );
        let account = crate::db::get_account(account_id)?;
        let storefront = crate::shop::fetch_storefront_from_riot_client(
            &account.riot_id,
            &account.tagline,
            cookies,
            region_setting.as_deref(),
        )
        .await
        .map_err(|e| e.to_string())?;

        crate::shop::save_storefront_cache(account_id, &storefront);
        return Ok(storefront);
    }

    let cookies = cookies.ok_or(NO_SESSION_MESSAGE)?;
    log::debug!("get_shop: fetching storefront for account {}", account_id);
    let (storefront, updated_cookies) = crate::shop::fetch_storefront(cookies, region_setting.as_deref())
        .await
        .map_err(|e| e.to_string())?;

    log::debug!("get_shop: storefront fetched, saving cache");
    crate::shop::save_storefront_cache(account_id, &storefront);

    log::debug!("get_shop: persisting updated cookies to YAML");
    if let Err(e) = save_account_cookies(account_id, &updated_cookies) {
        log::warn!(
            "Failed to save updated cookies for account {}: {}",
            account_id,
            e
        );
    }

    Ok(storefront)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_should_use_local_api() {
        assert!(should_use_local_api(1, Some(1), true));
        assert!(!should_use_local_api(1, Some(1), false));
        assert!(!should_use_local_api(1, Some(2), true));
        assert!(!should_use_local_api(1, None, true));
    }
}
