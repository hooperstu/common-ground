import { Truncated } from './Tooltip'
import { useLayoutEffect, useState } from 'react'
import { Command } from 'cmdk'
import { Search, type LucideIcon } from 'lucide-react'
import { Button, type ButtonSize } from './Button'
import { Kbd } from './Tag'
import { cspNonce } from './csp'
import { pageCommands } from './pageCommands'
import { shortcutText, useShortcuts } from './shortcuts'

/** One thing the palette can do. */
export type CommandAction = {
  id: string
  label: string
  icon?: LucideIcon
  /** Shown on the right, e.g. "⌘B". Display only: bind the key with useShortcuts. */
  shortcut?: string
  /** Extra words that should find this action ("dark", "theme" for "Switch to light theme"). */
  keywords?: string[]
  /** Runs when the action is picked; the palette then closes. */
  onSelect: () => void
  disabled?: boolean
}

/** A titled group of actions, shown in order. */
export type CommandGroup = { heading: string; actions: CommandAction[] }

/**
 * cmdk's dialog locks scrolling with a <style> element it writes itself. It takes the nonce from this
 * global (the get-nonce convention), so a strict style-src applies the lock instead of refusing it.
 */
function shareNonce() {
  const nonce = cspNonce()
  if (nonce) (globalThis as { __webpack_nonce__?: string }).__webpack_nonce__ = nonce
}

const GROUP_HEADING =
  '[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-2xs [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wide [&_[cmdk-group-heading]]:text-fg-subtle'

/**
 * ⌘K / Ctrl+K command palette: a modal search over everything the app can
 * do or go to, grouped. The app supplies the groups and owns the open state.
 * What the page on screen can do leads, as "This page": read from its header's
 * and panels' action buttons, so a new button is in the palette by itself.
 * Built on cmdk (combobox + listbox, fuzzy filtering).
 */
export function CommandPalette({
  open, onOpenChange, groups, placeholder = 'Type a command or search…', label = 'Command palette', emptyText = 'No results.', hotkey = 'k', pageCommands: page = true,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  groups: CommandGroup[]
  placeholder?: string
  /** Accessible name of the dialog. */
  label?: string
  /** Shown when nothing matches. */
  emptyText?: string
  /** Letter that toggles the palette with ⌘ / Ctrl, or false to bind it yourself. Default "k". */
  hotkey?: string | false
  /** Lead with what the page on screen can do (its header's and panels' actions, and usePageCommands). Default true. */
  pageCommands?: boolean
}) {
  if (open) shareNonce()
  // Read once, as it opens: the page behind can't change while the palette holds it.
  const [actions, setActions] = useState<CommandAction[]>([])
  useLayoutEffect(() => setActions(open && page ? pageCommands() : []), [open, page])
  const own: CommandGroup = { heading: 'This page', actions }
  // Works inside its own dialog too, where it closes the palette.
  useShortcuts(hotkey ? [{ keys: `mod+${hotkey}`, label, group: 'Everywhere', everywhere: true, onPress: () => onOpenChange(!open) }] : [])

  return (
    <Command.Dialog
      open={open}
      onOpenChange={onOpenChange}
      label={label}
      overlayClassName="fixed inset-0 z-(--layer-backdrop) bg-backdrop"
      contentClassName="fixed top-[15vh] left-1/2 z-(--layer-modal) w-[560px] max-w-[calc(100vw-2rem)] -translate-x-1/2 overflow-hidden rounded-md bg-surface-3 shadow-elevation-2"
    >
      <Command.Input
        placeholder={placeholder}
        className="h-10 w-full border-b border-line bg-transparent px-3 text-sm text-fg outline-none placeholder:text-fg-subtle"
      />
      <Command.List className="max-h-80 overflow-y-auto p-1">
        <Command.Empty className="px-3 py-6 text-center text-fg-muted">{emptyText}</Command.Empty>
        {[own, ...groups].filter((g) => g.actions.length > 0).map((g) => (
          <Command.Group key={g.heading} heading={g.heading} className={GROUP_HEADING}>
            {g.actions.map((a) => (
              <Command.Item
                key={a.id}
                value={`${g.heading} ${a.label}`}
                keywords={a.keywords}
                disabled={a.disabled}
                onSelect={() => {
                  // A page's action presses its button, which may open a dialog: only once the palette has gone.
                  if (g === own) {
                    onOpenChange(false)
                    window.setTimeout(a.onSelect, 0)
                    return
                  }
                  a.onSelect()
                  onOpenChange(false)
                }}
                className="flex h-row cursor-default items-center gap-2 rounded-sm px-2 text-fg data-[disabled=true]:opacity-50 data-[selected=true]:bg-primary data-[selected=true]:text-primary-fg"
              >
                {a.icon && <a.icon size={14} aria-hidden className="shrink-0 opacity-80" />}
                <Truncated><span className="flex-1 truncate">{a.label}</span></Truncated>
                {a.shortcut && <Kbd className="border-none bg-transparent text-current">{a.shortcut}</Kbd>}
              </Command.Item>
            ))}
          </Command.Group>
        ))}
      </Command.List>
    </Command.Dialog>
  )
}

/**
 * The button that opens the command palette: "Search" and the keys that do the same, as this platform
 * writes them. On a phone only the icon is drawn. Last in the app bar, in every app.
 */
export function CommandPaletteTrigger({ onOpen, label = 'Search', hotkey = 'k', size, className }: {
  onOpen: () => void
  /** What the palette is for, in a word or two. Its name on a phone too. */
  label?: string
  /** The palette's `hotkey`; false when it has none. */
  hotkey?: string | false
  size?: ButtonSize
  className?: string
}) {
  return (
    <Button
      variant="secondary"
      size={size}
      icon={Search}
      className={className}
      aria-haspopup="dialog"
      aria-keyshortcuts={hotkey ? `Meta+${hotkey.toUpperCase()} Control+${hotkey.toUpperCase()}` : undefined}
      onClick={onOpen}
    >
      <span className="max-sm:sr-only">{label}</span>
      {hotkey && <span aria-hidden className="flex max-sm:hidden"><Kbd>{shortcutText(`mod+${hotkey}`)}</Kbd></span>}
    </Button>
  )
}
