import { describe, it, expect } from 'vitest'
import { adjacentAccount } from './account-utils'

const accounts = [{ id: 5 }, { id: 2 }, { id: 9 }]

describe('adjacentAccount', () => {
  it('follows the list order, not the id order', () => {
    expect(adjacentAccount(accounts, 5, 'next')).toEqual({ id: 2 })
    expect(adjacentAccount(accounts, 9, 'previous')).toEqual({ id: 2 })
  })

  it('wraps from the last account to the first', () => {
    expect(adjacentAccount(accounts, 9, 'next')).toEqual({ id: 5 })
  })

  it('wraps from the first account to the last', () => {
    expect(adjacentAccount(accounts, 5, 'previous')).toEqual({ id: 9 })
  })

  it('starts from the end of the list when the current account was deleted', () => {
    expect(adjacentAccount(accounts, 100, 'next')).toEqual({ id: 5 })
    expect(adjacentAccount(accounts, 100, 'previous')).toEqual({ id: 9 })
  })

  it('returns undefined for an empty list', () => {
    expect(adjacentAccount([], 1, 'next')).toBeUndefined()
  })
})
