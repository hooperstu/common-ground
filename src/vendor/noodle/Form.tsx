import { useId, type ComponentProps, type FormEvent, type ReactNode } from 'react'
import { Form as BaseForm } from '@base-ui/react/form'
import { Fieldset as BaseFieldset } from '@base-ui/react/fieldset'
import clsx from 'clsx'
import { InfoLink } from './InfoLink'
import type { LayoutGap } from './Layout'

const GAP: Record<LayoutGap, string> = { 0: 'gap-0', 0.5: 'gap-0.5', 1: 'gap-1', 1.5: 'gap-1.5', 2: 'gap-2', 3: 'gap-3', 4: 'gap-4', 6: 'gap-6' }

export type FormProps = Omit<ComponentProps<'form'>, 'className' | 'style' | 'onSubmit' | 'children' | 'hidden'> & {
  /**
   * Called on submit. Unless the form posts to a server itself (`action` with
   * `native`), the browser's own submit is prevented first, so a client-side
   * form never reloads the page.
   */
  onSubmit?: (event: FormEvent<HTMLFormElement>, values: FormData) => void
  /**
   * Let the browser submit it (a real POST to `action`, as a sign-in page or
   * an Identity provider's consent page needs). onSubmit still runs first and
   * can call preventDefault.
   */
  native?: boolean
  /** Values sent with the form that aren't shown (a CSRF token, a return path): one hidden input each. */
  hidden?: Record<string, string | number | undefined | null>
  /**
   * Server-side errors by field `name`, shown on the matching Field and
   * cleared when the field changes (Base UI Form).
   */
  errors?: Record<string, string | string[]>
  /** Space between the form's children. Default 3. */
  gap?: LayoutGap
  /** Layout only. */
  className?: string
  children: ReactNode
}

/**
 * A form: the fields stacked with a standard gap, the browser's submit turned
 * into a callback with the values, hidden values written as hidden inputs,
 * and server errors routed to the matching Field. Put the buttons in an
 * `Inline justify="end"` at the end; the main one `type="submit"`.
 *
 *   <Form onSubmit={(_, v) => save(v.get('name'))} hidden={{ csrf }}>
 *     <Field label="Name"><TextInput name="name" required /></Field>
 *     <Inline justify="end"><Button type="submit" intent="primary">Save</Button></Inline>
 *   </Form>
 */
export function Form({ onSubmit, native, hidden, errors, gap = 3, className, children, noValidate = true, ...rest }: FormProps) {
  return (
    <BaseForm
      {...rest}
      noValidate={noValidate}
      errors={errors}
      onSubmit={(e: FormEvent<HTMLFormElement>) => {
        if (!native) e.preventDefault()
        onSubmit?.(e, new FormData(e.currentTarget))
      }}
      className={clsx('flex min-w-0 flex-col', GAP[gap], className)}
    >
      {hidden && Object.entries(hidden).map(([name, value]) => (value == null ? null : <input key={name} type="hidden" name={name} value={String(value)} />))}
      {children}
    </BaseForm>
  )
}

/**
 * A group of fields under a legend: the parts of an address, the options of
 * one setting, a step's questions. `disabled` disables every field in it.
 */
export function Fieldset({ legend, info, description, disabled, gap = 3, bordered, className, children }: {
  /** Names the group. Read before each field's own label. */
  legend: ReactNode
  /** A help topic (HelpProvider) that explains this: an Info link beside the legend, outside it, so the group keeps its own name. */
  info?: string
  /** One line under the legend. */
  description?: ReactNode
  disabled?: boolean
  /** Space between the fields. Default 3. */
  gap?: LayoutGap
  /** Draw it as a box (a hairline and padding), for a group among other groups. */
  bordered?: boolean
  /** Layout only. */
  className?: string
  children: ReactNode
}) {
  const descId = useId()
  return (
    <BaseFieldset.Root
      disabled={disabled}
      aria-describedby={description ? descId : undefined}
      className={clsx('m-0 flex min-w-0 flex-col border-0 p-0', GAP[gap], bordered && 'rounded-md border border-solid border-line p-3', className)}
    >
      {info ? (
        <div className="flex items-baseline gap-2">
          <BaseFieldset.Legend className="p-0 text-xs font-semibold text-fg">{legend}</BaseFieldset.Legend>
          <InfoLink topic={info} />
        </div>
      ) : (
        <BaseFieldset.Legend className="p-0 text-xs font-semibold text-fg">{legend}</BaseFieldset.Legend>
      )}
      {description && <p id={descId} className="m-0 -mt-2 text-2xs text-fg-muted">{description}</p>}
      {children}
    </BaseFieldset.Root>
  )
}
