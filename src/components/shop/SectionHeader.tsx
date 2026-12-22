import { formatCountdown } from '../../lib/shop-utils'

interface SectionHeaderProps {
  label: string
  countdown?: number | null
  onRefresh?: () => void
  refreshDisabled?: boolean
  refreshTitle?: string
  refreshing?: boolean
  onPreviousAccount?: () => void
  onNextAccount?: () => void
  switchDisabled?: boolean
}

const ICON_BUTTON_CLASS = "shrink-0 cursor-pointer rounded p-1 text-neutral-400 hover:text-white hover:bg-white/10 active:bg-white/20 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"

interface AccountSwitchButtonProps {
  label: string
  iconPath: string
  onClick: () => void
  disabled?: boolean
}

function AccountSwitchButton({ label, iconPath, onClick, disabled }: AccountSwitchButtonProps) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={ICON_BUTTON_CLASS}
      title={label}
      aria-label={label}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={3}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="w-3.5 h-3.5"
        aria-hidden="true"
      >
        <path d={iconPath} />
      </svg>
    </button>
  )
}

export function SectionHeader({
  label,
  countdown,
  onRefresh,
  refreshDisabled,
  refreshTitle = 'Refresh shop',
  refreshing,
  onPreviousAccount,
  onNextAccount,
  switchDisabled,
}: SectionHeaderProps) {
  return (
    <div className="flex items-center gap-3 mb-3">
      <span className="text-xs font-bold uppercase tracking-widest text-neutral-300 shrink-0">
        {label}
      </span>
      {countdown != null && countdown >= 0 && (
        <span className="text-xs tabular-nums text-neutral-500 shrink-0">
          {formatCountdown(countdown)}
        </span>
      )}
      <div className="flex-1 h-px bg-neutral-700/60" />
      {onPreviousAccount !== undefined && (
        <AccountSwitchButton
          label="Previous account"
          iconPath="M15 5l-7 7 7 7"
          onClick={onPreviousAccount}
          disabled={switchDisabled}
        />
      )}
      {onRefresh !== undefined && (
        <button
          onClick={onRefresh}
          disabled={refreshDisabled}
          className={ICON_BUTTON_CLASS}
          title={refreshTitle}
        >
          <img
            src="/refresh-icon.svg"
            alt="Refresh"
            className={`w-3.5 h-3.5${refreshing ? ' animate-spin' : ''}`}
          />
        </button>
      )}
      {onNextAccount !== undefined && (
        <AccountSwitchButton
          label="Next account"
          iconPath="M9 5l7 7-7 7"
          onClick={onNextAccount}
          disabled={switchDisabled}
        />
      )}
    </div>
  )
}
