import { useState, type ComponentProps } from 'react'
import { TextInput } from './Input'

/**
 * A text box over a value that is not text: a list written "north, south", or a number among other
 * things. Writing the value back as text on every key takes away what is half typed: the comma of
 * "north, " and the point of "1." vanish, so a second name or a decimal can't be typed at all
 * (FB-348). This keeps the text as typed for as long as it still means the value it is given.
 */
export function ParsedInput<T>({ value, show, parse, onValueChange, ...rest }: Omit<ComponentProps<typeof TextInput>, 'value' | 'defaultValue' | 'onChange' | 'onValueChange' | 'type'> & {
  value: T
  /** The value as text. */
  show: (value: T) => string
  /** The text as a value. */
  parse: (text: string) => T
  onValueChange: (value: T) => void
}) {
  const [typed, setTyped] = useState('')
  const shown = show(value)
  return (
    <TextInput
      {...rest}
      value={show(parse(typed)) === shown ? typed : shown}
      onChange={(e) => {
        const text = e.currentTarget.value
        setTyped(text)
        onValueChange(parse(text))
      }}
    />
  )
}

/** "a, b" as its parts, for ParsedInput. */
export const parseList = (text: string): string[] => text.split(',').map((s) => s.trim()).filter(Boolean)
/** The parts as "a, b". */
export const showList = (parts: readonly string[]): string => parts.join(', ')
