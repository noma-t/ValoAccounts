import { useState, useEffect } from 'react'
import { listen } from '@tauri-apps/api/event'
import { getSettings, getValorantStatus } from '../lib/tauri'

const VALORANT_STATUS_EVENT = 'valorant-status'

/**
 * The account Valorant is running with, or null while Valorant is not running.
 *
 * Accounts cannot be switched while Valorant is running, so the selected
 * account is read once each time Valorant starts.
 */
export function useValorantAccountId(): number | null {
  const [valorantAccountId, setValorantAccountId] = useState<number | null>(null)

  useEffect(() => {
    // Identifies the latest status, so that a late settings read is dropped
    let statusId = 0
    let disposed = false

    const applyStatus = async (running: boolean) => {
      const id = ++statusId
      const accountId = running ? (await getSettings()).active_account_id : null
      if (!disposed && id === statusId) setValorantAccountId(accountId)
    }

    const logError = (e: unknown) => console.error('Failed to read the Valorant status:', e)

    const unlisten = listen<boolean>(VALORANT_STATUS_EVENT, ({ payload }) => {
      applyStatus(payload).catch(logError)
    })
    unlisten
      .then(async () => {
        const idBeforeRead = statusId
        const running = await getValorantStatus()
        // An event received in the meantime is newer than this result
        if (!disposed && idBeforeRead === statusId) await applyStatus(running)
      })
      .catch(logError)

    return () => {
      disposed = true
      unlisten.then((stop) => stop()).catch(() => {})
    }
  }, [])

  return valorantAccountId
}
