import { useContext, useId, type ComponentProps, type ReactNode } from 'react'
import { Fieldset as BaseFieldset } from '@base-ui/react/fieldset'
import { Field as BaseField } from '@base-ui/react/field'
import { Checkbox as BaseCheckbox } from '@base-ui/react/checkbox'
import { Switch as BaseSwitch } from '@base-ui/react/switch'
import { Radio as BaseRadio } from '@base-ui/react/radio'
import { RadioGroup as BaseRadioGroup } from '@base-ui/react/radio-group'
import { Check, Minus } from 'lucide-react'
import clsx from 'clsx'
import { markFocus } from './fieldFocus'
import { InField } from './fieldScope'
import { InfoLink } from './InfoLink'

const label = 'inline-flex cursor-default items-center gap-2 text-xs text-fg select-none has-[[data-disabled]]:opacity-50'

/**
 * The label around a toggle. Inside a Field, Base UI gives every control in it the Field's name and id, so
 * each tick box of a set would be read out as the same thing (FB-353): one with words of its own gets a
 * Field.Item, which keeps its id its own, and is named by them. A bare toggle takes the Field's name.
 */
function Labelled({ className, words, children }: { className?: string; words: ReactNode; children: (named: { 'aria-labelledby'?: string }) => ReactNode }) {
  const id = useId()
  const inField = useContext(InField)
  const cls = clsx(label, className)
  if (!inField || words == null || words === false || words === '') return <label className={cls}>{children({})}{words}</label>
  return (
    <BaseField.Item render={<label className={cls} />}>
      {children({ 'aria-labelledby': id })}
      <span id={id} className="contents">{words}</span>
    </BaseField.Item>
  )
}

/** Checkbox with its label. `indeterminate` for "some selected". */
export function Checkbox({ children, className, ...rest }: Omit<ComponentProps<typeof BaseCheckbox.Root>, 'className'> & {
  children?: ReactNode
  className?: string
}) {
  return (
    <Labelled className={className} words={children}>{(named) => (
      <BaseCheckbox.Root
        className={clsx('relative flex size-3.5 shrink-0 items-center justify-center rounded-sm border border-line-field bg-field text-primary-fg before:absolute before:-inset-[5px] before:content-[\'\'] pointer-coarse:before:-inset-[15px] data-checked:border-primary data-checked:bg-primary data-indeterminate:border-primary data-indeterminate:bg-primary', markFocus)}
        {...(rest['aria-label'] ? {} : named)}
        {...rest}
      >
        <BaseCheckbox.Indicator
          className="data-unchecked:hidden"
          render={(props, state) => (
            <span {...props}>{state.indeterminate ? <Minus size={10} strokeWidth={3} /> : <Check size={10} strokeWidth={3} />}</span>
          )}
        />
      </BaseCheckbox.Root>
    )}</Labelled>
  )
}

/** On/off that applies immediately. For a choice that's submitted later, use a Checkbox. */
export function Switch({ children, className, ...rest }: Omit<ComponentProps<typeof BaseSwitch.Root>, 'className'> & {
  children?: ReactNode
  className?: string
}) {
  return (
    <Labelled className={className} words={children}>{(named) => (
      <BaseSwitch.Root className={clsx('relative flex h-3.5 w-6.5 shrink-0 rounded-full border border-line-field bg-surface-active p-px transition-colors data-checked:border-primary data-checked:bg-primary', markFocus)}
        {...(rest['aria-label'] ? {} : named)}
        {...rest}
      >
        <BaseSwitch.Thumb className="size-2.5 rounded-full bg-fg-muted shadow-elevation-1 transition-transform duration-(--duration-base) data-checked:translate-x-3 data-checked:bg-primary-fg" />
      </BaseSwitch.Root>
    )}</Labelled>
  )
}

/** One option of a RadioGroup drawn from `items`. */
export type RadioItem = { value: string; label: ReactNode; disabled?: boolean }

/**
 * One choice, every option in view. Give it `label` and `items` and it draws
 * its own legend and radio buttons: the same shape as Select, for two to five
 * options (more: Select). Or pass Radio children and name the group yourself
 * with a Fieldset. Never put it in a Field: a Field labels one control, so
 * every radio button in it would get the same id.
 */
export function RadioGroup({ className, orientation = 'vertical', label: legend, info, description, items, children, disabled, ...rest }: Omit<ComponentProps<typeof BaseRadioGroup>, 'className'> & {
  className?: string
  orientation?: 'vertical' | 'horizontal'
  /** The group's visible name, drawn as its legend. */
  label?: ReactNode
  /** A help topic (HelpProvider) beside the label. */
  info?: string
  /** One line under the label. */
  description?: ReactNode
  /** The options, instead of Radio children. */
  items?: readonly RadioItem[]
}) {
  const descId = useId()
  const group = (
    <BaseRadioGroup disabled={disabled} className={clsx('flex', orientation === 'vertical' ? 'flex-col gap-1.5' : 'flex-row flex-wrap gap-4', legend === undefined && className)} {...rest}>
      {items ? items.map((x) => <Radio key={x.value} value={x.value} disabled={x.disabled}>{x.label}</Radio>) : children}
    </BaseRadioGroup>
  )
  if (legend === undefined) return group
  const says = <BaseFieldset.Legend className="p-0 text-xs font-semibold text-fg">{legend}</BaseFieldset.Legend>
  return (
    <BaseFieldset.Root disabled={disabled} aria-describedby={description ? descId : undefined} className={clsx('m-0 flex min-w-0 flex-col gap-1.5 border-0 p-0', className)}>
      {info ? <div className="flex items-baseline gap-2">{says}<InfoLink topic={info} /></div> : says}
      {description && <p id={descId} className="m-0 -mt-1 text-2xs text-fg-muted">{description}</p>}
      {group}
    </BaseFieldset.Root>
  )
}

export function Radio({ children, className, ...rest }: Omit<ComponentProps<typeof BaseRadio.Root>, 'className'> & {
  children?: ReactNode
  className?: string
}) {
  return (
    <Labelled className={className} words={children}>{(named) => (
      <BaseRadio.Root
        className={clsx('flex size-3.5 shrink-0 items-center justify-center rounded-full border border-line-field bg-field data-checked:border-primary data-checked:bg-primary', markFocus)}
        {...(rest['aria-label'] ? {} : named)}
        {...rest}
      >
        <BaseRadio.Indicator className="size-1.5 rounded-full bg-primary-fg data-unchecked:hidden" />
      </BaseRadio.Root>
    )}</Labelled>
  )
}
