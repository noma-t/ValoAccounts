import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ShopWindow } from './ShopWindow'
import * as tauri from '../lib/tauri'
import type { SkinWeapon, Storefront } from '../lib/tauri'
import type { Account } from '../types/account'

const { setTitle, listeners } = vi.hoisted(() => ({
  setTitle: vi.fn(() => Promise.resolve()),
  listeners: new Map<string, (event: { payload: number }) => void>(),
}))

vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({
    close: vi.fn(),
    setTitle,
    listen: (name: string, handler: (event: { payload: number }) => void) => {
      listeners.set(name, handler)
      return Promise.resolve(() => {})
    },
  }),
}))

vi.mock('../lib/tauri', async (importActual) => ({
  ...(await importActual<typeof import('../lib/tauri')>()),
  isDemoMode: vi.fn(),
  listAccounts: vi.fn(),
  getAccountCookies: vi.fn(),
  getShop: vi.fn(),
  getSkinInfoBatch: vi.fn(),
}))

function account(id: number, riot_id: string): Account {
  return {
    id,
    riot_id,
    tagline: 'JP1',
    username: null,
    has_password: false,
    rank: null,
    is_active: false,
    data_folder: null,
    created_at: '',
    updated_at: '',
  }
}

function storefront(accountId: number): Storefront {
  return {
    daily_offers: [{ skin_uuid: `skin-${accountId}`, vp_cost: 1775 }],
    daily_remaining_secs: 3600,
    accessories: null,
    accessories_remaining_secs: null,
    night_market: null,
    night_market_remaining_secs: null,
  }
}

function skin(uuid: string): SkinWeapon {
  return {
    uuid,
    display_name: uuid,
    display_icon: null,
    tier_uuid: null,
    tier_color: null,
    tier_rank: null,
    tier_icon: null,
  }
}

const next = () => screen.getByRole('button', { name: 'Next account' })
const previous = () => screen.getByRole('button', { name: 'Previous account' })

describe('ShopWindow account switching', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    listeners.clear()
    vi.mocked(tauri.isDemoMode).mockResolvedValue(false)
    vi.mocked(tauri.listAccounts).mockResolvedValue([
      account(5, 'First'),
      account(2, 'Second'),
      account(9, 'Third'),
    ])
    vi.mocked(tauri.getAccountCookies).mockResolvedValue(null)
    vi.mocked(tauri.getShop).mockImplementation(async (id) => storefront(id))
    vi.mocked(tauri.getSkinInfoBatch).mockImplementation(async (uuids) => uuids.map(skin))
  })

  it('shows the next account and updates the window title', async () => {
    render(<ShopWindow accountId={5} />)
    await screen.findByText('skin-5')

    await userEvent.click(next())

    expect(await screen.findByText('skin-2')).toBeInTheDocument()
    expect(screen.queryByText('skin-5')).not.toBeInTheDocument()
    expect(setTitle).toHaveBeenLastCalledWith('Second#JP1')
  })

  it('wraps from the last account to the first', async () => {
    render(<ShopWindow accountId={9} />)
    await screen.findByText('skin-9')

    await userEvent.click(next())

    expect(await screen.findByText('skin-5')).toBeInTheDocument()
  })

  it('wraps from the first account to the last', async () => {
    render(<ShopWindow accountId={5} />)
    await screen.findByText('skin-5')

    await userEvent.click(previous())

    expect(await screen.findByText('skin-9')).toBeInTheDocument()
  })

  it('can leave an account whose shop failed to load', async () => {
    vi.mocked(tauri.getShop).mockImplementation(async (id) => {
      if (id === 5) throw 'No session found'
      return storefront(id)
    })
    render(<ShopWindow accountId={5} />)
    await screen.findByText('No session found')

    await userEvent.click(next())

    expect(await screen.findByText('skin-2')).toBeInTheDocument()
    expect(screen.queryByText('No session found')).not.toBeInTheDocument()
  })

  it('disables switching while a shop is loading', async () => {
    vi.mocked(tauri.getShop).mockReturnValue(new Promise(() => {}))
    render(<ShopWindow accountId={5} />)

    await waitFor(() => expect(next()).toBeDisabled())
    expect(previous()).toBeDisabled()
  })

  it('shows the requested account and ignores the late result of the previous one', async () => {
    let resolveLate: (value: Storefront) => void = () => {}
    vi.mocked(tauri.getShop).mockImplementation((id) =>
      id === 2
        ? new Promise((resolve) => { resolveLate = resolve })
        : Promise.resolve(storefront(id))
    )
    render(<ShopWindow accountId={5} />)
    await screen.findByText('skin-5')
    await userEvent.click(next())
    await waitFor(() => expect(tauri.getShop).toHaveBeenCalledWith(2, null, false))

    act(() => listeners.get('shop-show-account')?.({ payload: 5 }))
    await screen.findByText('skin-5')
    await act(async () => resolveLate(storefront(2)))

    expect(screen.getByText('skin-5')).toBeInTheDocument()
    expect(screen.queryByText('skin-2')).not.toBeInTheDocument()
    expect(setTitle).toHaveBeenLastCalledWith('First#JP1')
  })
})
