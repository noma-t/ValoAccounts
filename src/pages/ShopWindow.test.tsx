import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ShopWindow } from './ShopWindow'
import * as tauri from '../lib/tauri'
import type { SkinWeapon, Storefront } from '../lib/tauri'
import type { Account } from '../types/account'
import type { Settings } from '../types/settings'

const { setTitle, listeners, appListeners } = vi.hoisted(() => ({
  setTitle: vi.fn(() => Promise.resolve()),
  listeners: new Map<string, (event: { payload: number }) => void>(),
  appListeners: new Map<string, (event: { payload: boolean }) => void>(),
}))

vi.mock('@tauri-apps/api/event', () => ({
  listen: (name: string, handler: (event: { payload: boolean }) => void) => {
    appListeners.set(name, handler)
    return Promise.resolve(() => {})
  },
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
  getSettings: vi.fn(),
  getRiotClientStatus: vi.fn(),
  getValorantStatus: vi.fn(),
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

function settings(active_account_id: number | null): Settings {
  return {
    id: 1,
    active_account_id,
    riot_client_service_path: null,
    riot_client_data_path: null,
    account_data_path: null,
    henrikdev_api_key: null,
    region: null,
    launched: true,
    created_at: '',
    updated_at: '',
  }
}

const refresh = () => screen.getByRole('button', { name: 'Refresh' })
const next = () => screen.getByRole('button', { name: 'Next account' })
const previous = () => screen.getByRole('button', { name: 'Previous account' })

describe('ShopWindow', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    listeners.clear()
    appListeners.clear()
    vi.mocked(tauri.getSettings).mockResolvedValue(settings(5))
    vi.mocked(tauri.getRiotClientStatus).mockResolvedValue(false)
    vi.mocked(tauri.getValorantStatus).mockResolvedValue(false)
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

  it('refreshes the selected account while only Riot Client is running', async () => {
    vi.mocked(tauri.getRiotClientStatus).mockResolvedValue(true)
    render(<ShopWindow accountId={5} />)
    await screen.findByText('skin-5')

    await userEvent.click(refresh())

    await waitFor(() => expect(tauri.getShop).toHaveBeenLastCalledWith(5, null, true))
  })

  it('disables refreshing only for the selected account while Valorant is running', async () => {
    vi.mocked(tauri.getRiotClientStatus).mockResolvedValue(true)
    vi.mocked(tauri.getValorantStatus).mockResolvedValue(true)
    render(<ShopWindow accountId={5} />)
    await screen.findByText('skin-5')
    await waitFor(() => expect(refresh()).toBeDisabled())

    await userEvent.click(next())
    await screen.findByText('skin-2')
    await waitFor(() => expect(refresh()).toBeEnabled())

    await userEvent.click(previous())
    await screen.findByText('skin-5')
    await waitFor(() => expect(refresh()).toBeDisabled())
    expect(next()).toBeEnabled()
  })

  it('follows Valorant starting and exiting, using the account selected at that time', async () => {
    vi.mocked(tauri.getSettings).mockResolvedValue(settings(2))
    render(<ShopWindow accountId={5} />)
    await screen.findByText('skin-5')
    await waitFor(() => expect(refresh()).toBeEnabled())

    vi.mocked(tauri.getSettings).mockResolvedValue(settings(5))
    act(() => appListeners.get('valorant-status')?.({ payload: true }))
    await waitFor(() => expect(refresh()).toBeDisabled())

    act(() => appListeners.get('valorant-status')?.({ payload: false }))
    await waitFor(() => expect(refresh()).toBeEnabled())
  })
})
