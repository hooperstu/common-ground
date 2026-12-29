/**
 * The report document (reportkit/1, contracts/schemas/reportkit-1.schema.json) as the browser reads
 * it. The server has already validated and checked it (kit/document, Go); these types only describe it.
 */
export type Scalar = string | number | boolean | null
export type Node = { type: string; id?: string; [k: string]: unknown }
export type Column = { name: string; type: string; label?: string; terms?: string; format?: NumberFormat; description?: string }
export type Dataset = { columns: Column[]; rows: number; inline?: Scalar[][]; file?: string; source?: string; geometry?: Record<string, string> }
export type Term = { code: string | number; label: string; order?: number; tone?: string; colour?: string; description?: string }
export type Page = { id: string; title: string; body: Node[]; navigation?: 'single' | 'sectioned' }
export type Interaction =
  | { type: 'select_filters'; source: string; target: string | string[]; field: string | string[]; target_field?: string | string[]; via?: { dataset: string; from: string; to: string }; cascade?: boolean }
  | { type: 'drill_through'; source: string; dataset: string; field: string | string[]; target_field?: string | string[]; via?: { dataset: string; from: string; to: string }; when?: Record<string, Scalar | Scalar[]>; label?: string; title?: string; columns?: string[] }
  | { type: 'switch_view'; source: string; views: Record<string, string[]> }
  | { type: 'control_filters'; source: string; dataset: string; field: string; operator?: 'eq' | 'in' | 'between' | 'lte' | 'gte' }
export type Doc = {
  schema: 'reportkit/1'
  kit: string
  title: string
  description?: string
  as_at?: string
  language?: string
  parameters?: Record<string, Scalar | Scalar[]>
  terms?: Record<string, Term[]>
  datasets?: Record<string, Dataset>
  pages: Page[]
  interactions?: Interaction[]
}
/**
 * How a number reads. App charts only (not in reportkit/1 documents): `bytes`, a size in binary
 * steps (1.5 KB, 2.3 GB); `seconds`, a duration in its natural step (250 ms, 45 s, 12 min, 3 h).
 */
export type NumberFormat = { digits?: number; unit?: string; prefix?: string; percent?: boolean; compact?: boolean; bytes?: boolean; seconds?: boolean }
export type Measure = string | Partial<Record<'count' | 'count_distinct' | 'sum' | 'mean' | 'median' | 'min' | 'max', string>>
