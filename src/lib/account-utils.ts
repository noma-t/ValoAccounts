import type { Account } from '../types/account'

export type AccountDirection = 'previous' | 'next'

/**
 * Account next to `currentId` in list order, wrapping around at both ends.
 * When `currentId` is no longer in the list, "next" is the first account and
 * "previous" is the last one.
 */
export function adjacentAccount<T extends Pick<Account, 'id'>>(
  accounts: readonly T[],
  currentId: number,
  direction: AccountDirection
): T | undefined {
  const index = accounts.findIndex((a) => a.id === currentId)
  if (direction === 'next') return accounts[(index + 1) % accounts.length]
  return accounts[index > 0 ? index - 1 : accounts.length - 1]
}

export function shopWindowTitle(account: Pick<Account, 'riot_id' | 'tagline'>): string {
  return account.tagline
    ? `${account.riot_id}#${account.tagline}`
    : (account.riot_id ?? 'Shop')
}
