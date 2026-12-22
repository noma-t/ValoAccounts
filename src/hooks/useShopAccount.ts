import { useState, useEffect, useCallback, useRef } from 'react'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { listAccounts } from '../lib/tauri'
import { adjacentAccount, shopWindowTitle } from '../lib/account-utils'
import type { AccountDirection } from '../lib/account-utils'
import type { Account } from '../types/account'

/** Emitted by `open_shop_window` when the window of the account is already open. */
const SHOW_ACCOUNT_EVENT = 'shop-show-account'

/** The account displayed in a shop window, and the ways to change it. */
export function useShopAccount(initialAccountId: number, onError: (message: string) => void) {
  const [accountId, setAccountId] = useState(initialAccountId)
  // Read after awaiting the list, so that consecutive clicks each move one step
  const accountIdRef = useRef(initialAccountId)

  const show = useCallback(async (
    select: (accounts: Account[], currentId: number) => Account | undefined
  ) => {
    try {
      const account = select(await listAccounts(), accountIdRef.current)
      if (!account) return
      accountIdRef.current = account.id
      setAccountId(account.id)
      await getCurrentWindow().setTitle(shopWindowTitle(account))
    } catch (e) {
      onError(String(e))
    }
  }, [onError])

  const showAdjacent = useCallback((direction: AccountDirection) => (
    show((accounts, currentId) => adjacentAccount(accounts, currentId, direction))
  ), [show])

  useEffect(() => {
    const unlisten = getCurrentWindow().listen<number>(SHOW_ACCOUNT_EVENT, ({ payload }) => {
      show((accounts) => accounts.find((a) => a.id === payload))
    })
    return () => {
      unlisten.then((stop) => stop()).catch(() => {})
    }
  }, [show])

  return { accountId, showAdjacent }
}
