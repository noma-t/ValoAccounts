import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AccountsPage } from './AccountsPage'
import { ToastProvider } from '../components/Toast'
import * as tauri from '../lib/tauri'
import type { Account } from '../types/account'
import type { Settings } from '../types/settings'

vi.mock('../lib/tauri', async (importActual) => ({
  ...(await importActual<typeof import('../lib/tauri')>()),
  listAccounts: vi.fn(),
  getSettings: vi.fn(),
  switchAccount: vi.fn(),
  openShopWindow: vi.fn(),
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

const SETTINGS: Settings = {
  id: 1,
  active_account_id: null,
  riot_client_service_path: null,
  riot_client_data_path: null,
  account_data_path: null,
  henrikdev_api_key: null,
  region: null,
  launched: true,
  created_at: '',
  updated_at: '',
}

function renderPage(valorantRunning = false) {
  render(
    <ToastProvider>
      <AccountsPage valorantRunning={valorantRunning} />
    </ToastProvider>
  )
}

/** The select button has no label, and is the last button of a card. */
const selectButton = () => screen.getAllByRole('button').slice(-1)[0]

describe('AccountsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(tauri.listAccounts).mockResolvedValue([account(5, 'First')])
    vi.mocked(tauri.getSettings).mockResolvedValue(SETTINGS)
    vi.mocked(tauri.switchAccount).mockResolvedValue(undefined)
    vi.mocked(tauri.openShopWindow).mockResolvedValue(undefined)
  })

  it('lists the accounts in the order they are returned', async () => {
    vi.mocked(tauri.listAccounts).mockResolvedValue([account(5, 'First'), account(2, 'Second')])
    renderPage()

    await screen.findByText('First')
    const riotIds = screen.getAllByTitle('Copy Riot ID').map((e) => e.textContent)
    expect(riotIds).toEqual(['First#JP1', 'Second#JP1'])
  })

  it('switches to the account that is selected', async () => {
    renderPage()
    await screen.findByText('First')

    await userEvent.click(selectButton())

    expect(tauri.switchAccount).toHaveBeenCalledExactlyOnceWith(5)
  })

  it('clears the selection when the selected account is selected again', async () => {
    renderPage()
    await screen.findByText('First')

    await userEvent.click(selectButton())
    await waitFor(() => expect(selectButton()).toBeEnabled())
    await userEvent.click(selectButton())

    expect(tauri.switchAccount).toHaveBeenLastCalledWith(null)
  })

  it('shows an error when switching fails', async () => {
    vi.mocked(tauri.switchAccount).mockRejectedValue('failed')
    renderPage()
    await screen.findByText('First')

    await userEvent.click(selectButton())

    expect(await screen.findByText('Failed to switch account')).toBeInTheDocument()
  })

  it('disables switching but not the shop while Valorant is running', async () => {
    renderPage(true)
    await screen.findByText('First')
    expect(selectButton()).toBeDisabled()

    await userEvent.click(screen.getByTitle('Shop'))

    expect(tauri.openShopWindow).toHaveBeenCalledWith(5, 'First#JP1')
  })
})
