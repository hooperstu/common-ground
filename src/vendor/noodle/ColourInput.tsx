import { useEffect, useState, type ComponentProps } from 'react'
import { Input } from '@base-ui/react/input'
import clsx from 'clsx'
import { markFocus } from './fieldFocus'
import { TextInput, type ControlSize } from './Input'

/**
 * A typed colour as '#rrggbb' (lower case), or null when it isn't one.
 * Accepts '#rgb', 'rgb', '#rrggbb' and 'rrggbb', any case, with spaces around.
 */
export function toHex(text: string): string | null {
  const v = text.trim().replace(/^#?/, '').toLowerCase()
  if (/^[0-9a-f]{6}$/.test(v)) return `#${v}`
  if (/^[0-9a-f]{3}$/.test(v)) return `#${v[0]}${v[0]}${v[1]}${v[1]}${v[2]}${v[2]}`
  return null
}

export type ColourInputProps = Omit<ComponentProps<typeof Input>, 'size' | 'className' | 'value' | 'defaultValue' | 'onChange' | 'type'> & {
  /** The colour, '#rrggbb'. Anything else shows as typed and is marked invalid. */
  value: string
  /** Called with '#rrggbb' (lower case) when the person picks a colour or types a whole one. Never with a half-typed value. */
  onValueChange: (hex: string) => void
  /** The swatch button's accessible name. Default "Pick a colour"; name the field ("Pick the page background"). */
  pickerLabel?: string
  size?: ControlSize
  className?: string
}

const SWATCH: Record<ControlSize, string> = { sm: 'size-4', md: 'size-5', lg: 'size-6' }

/**
 * One colour: a swatch that opens the platform's colour picker (with its
 * eyedropper where the browser has one) and the hex value, typable. Nothing is
 * fetched and no inline styles are written (strict CSP): the swatch is the
 * browser's own colour control, which paints its value itself. Wrap in a Field
 * for its label, description and error.
 */
export function ColourInput({ value, onValueChange, pickerLabel = 'Pick a colour', size = 'md', disabled, className, ...rest }: ColourInputProps) {
  // The box holds what is typed; it follows `value` when the colour changes from outside (the picker, a reset).
  const [text, setText] = useState(value)
  useEffect(() => {
    setText((t) => (toHex(t) === toHex(value) ? t : value))
  }, [value])
  const hex = toHex(text)
  // A colour control always holds a colour: black until there is one (written as text, not a style).
  const swatch = toHex(value) ?? hex ?? toHex('000')!
  return (
    <TextInput
      {...rest}
      mono
      size={size}
      disabled={disabled}
      value={text}
      spellCheck={false}
      autoComplete="off"
      aria-invalid={text !== '' && !hex ? true : rest['aria-invalid']}
      onChange={(e) => {
        const v = e.currentTarget.value
        setText(v)
        const h = toHex(v)
        if (h) onValueChange(h)
      }}
      onBlur={(e) => {
        if (hex) setText(hex) // tidy a whole colour to '#rrggbb' once the person leaves the box
        rest.onBlur?.(e)
      }}
      className={className}
      rightElement={
        <input
          type="color"
          aria-label={pickerLabel}
          disabled={disabled}
          value={swatch}
          onChange={(e) => {
            setText(e.currentTarget.value)
            onValueChange(e.currentTarget.value)
          }}
          className={clsx(
            SWATCH[size],
            'mr-1 shrink-0 cursor-pointer appearance-none rounded-sm border border-line-strong bg-transparent p-0 disabled:cursor-not-allowed',
            '[&::-webkit-color-swatch-wrapper]:p-0 [&::-webkit-color-swatch]:rounded-sm [&::-webkit-color-swatch]:border-0 [&::-moz-color-swatch]:rounded-sm [&::-moz-color-swatch]:border-0',
            markFocus,
          )}
        />
      }
    />
  )
}
