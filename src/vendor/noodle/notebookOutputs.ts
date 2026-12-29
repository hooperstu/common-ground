import { joinStream } from './ansi'
import type { NotebookOutput } from './OutputView'

/**
 * A cell's outputs kept the way Jupyter's front end keeps them, as pure
 * functions over plain data, so every app gets the same semantics:
 *
 * - appendOutput: consecutive stream text of one name joins into one output,
 *   with \r and \b folded (progress bars redraw their line, across chunks);
 * - clearOutputs: clear_output empties the outputs now, or with `wait` just
 *   before the next output arrives (smooth progress and animation);
 * - applyUpdate: update_display_data replaces every output with that display
 *   id, in this cell or any other.
 *
 * The pending clear lives on the cell as `clearPending`, beside `outputs`, so
 * it is saved, undone and passed around with the outputs it belongs to.
 */
export type OutputState = { outputs?: NotebookOutput[]; clearPending?: boolean }

/** Add one output: streams join, a pending clear happens first. Returns a new object of the same shape. */
export function appendOutput<T extends OutputState>(cell: T, output: NotebookOutput): T {
  let outputs = cell.clearPending ? [] : (cell.outputs ?? [])
  if (output.type === 'stream') {
    const last = outputs[outputs.length - 1]
    if (last?.type === 'stream' && last.name === output.name) {
      outputs = [...outputs.slice(0, -1), { ...last, text: joinStream(last.text, output.text) }]
    } else outputs = [...outputs, { ...output, text: joinStream('', output.text) }]
  } else outputs = [...outputs, output]
  return { ...cell, outputs, clearPending: false }
}

/**
 * clear_output. Without `wait` the outputs go now; with `wait: true` they stay
 * until the next output, which replaces them (so nothing flickers).
 */
export function clearOutputs<T extends OutputState>(cell: T, { wait = false }: { wait?: boolean } = {}): T {
  return wait ? { ...cell, clearPending: true } : { ...cell, outputs: [], clearPending: false }
}

const replace = (outputs: NotebookOutput[], displayId: string, data: Record<string, unknown>, metadata?: Record<string, unknown>) => {
  let changed = false
  const next = outputs.map((o) => {
    if (o.type !== 'data' || o.displayId !== displayId) return o
    changed = true
    return { ...o, data, metadata: metadata ?? {} }
  })
  return changed ? next : outputs
}

/**
 * update_display_data: every data output with this display id takes the new
 * data and metadata, wherever it is. Pass a list of cells (each with
 * `outputs`) or one list of outputs. Returns the same array when nothing
 * matched, and keeps unchanged cells as they were (cheap for React).
 */
export function applyUpdate<C extends OutputState>(cells: C[], displayId: string, data: Record<string, unknown>, metadata?: Record<string, unknown>): C[]
export function applyUpdate(outputs: NotebookOutput[], displayId: string, data: Record<string, unknown>, metadata?: Record<string, unknown>): NotebookOutput[]
export function applyUpdate(list: (OutputState | NotebookOutput)[], displayId: string, data: Record<string, unknown>, metadata?: Record<string, unknown>) {
  if (!displayId || !list.length) return list
  const isOutput = (x: unknown): x is NotebookOutput => !!x && typeof x === 'object' && 'type' in x && !('outputs' in x)
  if (list.every(isOutput)) return replace(list, displayId, data, metadata)
  let changed = false
  const next = list.map((c) => {
    const cell = c as OutputState
    if (!cell.outputs?.length) return c
    const outputs = replace(cell.outputs, displayId, data, metadata)
    if (outputs === cell.outputs) return c
    changed = true
    return { ...cell, outputs }
  })
  return changed ? next : list
}

/**
 * Many outputs (a loop that displays 10,000 times): the first and last of
 * them, and how many are left out between. Draw `head`, a line saying
 * "1,234 outputs not shown", then `tail`, whose first item is
 * `outputs[tailStart]` (for "Output 9,950 of cell 4"). `max` 0 keeps them all.
 */
export function limitOutputs(outputs: NotebookOutput[], max = 100): { head: NotebookOutput[]; tail: NotebookOutput[]; hidden: number; tailStart: number } {
  if (!max || outputs.length <= max) return { head: outputs, tail: [], hidden: 0, tailStart: outputs.length }
  const h = Math.ceil(max / 2)
  const t = max - h
  return { head: outputs.slice(0, h), tail: outputs.slice(outputs.length - t), hidden: outputs.length - max, tailStart: outputs.length - t }
}
