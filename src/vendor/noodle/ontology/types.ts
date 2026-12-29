/**
 * The ontology as data (FB-037): the shapes of a `noodle.ontology/1`
 * document, matching feedback/noodle-platform/ontology/meta-model.schema.json
 * (source of truth: analysis-stack-app contracts/ontology/). A document is
 * a namespace's kinds and the relations between them, with no functions in
 * it, so it can come from a server, be added by an app at runtime and carry
 * access rules. The record system's RecordSchema is built from a kind with
 * `schemaFromKind` (or any descriptor with `schemaFromDescriptor`).
 */
import type { FieldKind, FieldPlacement, StatusCategory } from '../record/types'

/** Meaning on an option or a move. 'none' is plain. */
export type DescriptorIntent = 'primary' | 'success' | 'warning' | 'danger' | 'none'

export type OptionDescriptor = { value: string; label: string; intent?: DescriptorIntent; icon?: string; description?: string }

/** A field, with data where FieldDef has functions: `pattern` for validate, `optionsFrom` and `ref` for options. */
export type FieldDescriptor = {
  key: string
  label: string
  kind: FieldKind
  placement?: FieldPlacement
  editable?: boolean
  required?: boolean
  options?: OptionDescriptor[]
  /** A Records API path that returns the options (people, compartments). */
  optionsFrom?: string
  /** For reference and references: the kind linked to ('access.compartment', or '*'). */
  ref?: string
  /** A reference with an access cue (compartments). */
  access?: boolean
  language?: 'sql' | 'python' | 'r' | 'yaml' | 'json' | 'markdown'
  unit?: string
  min?: number
  max?: number
  filter?: boolean
  search?: boolean
  card?: boolean
  column?: boolean
  create?: boolean
  bulk?: boolean
  empty?: string
  help?: string
  /** A regular expression the whole value must match (replaces validate). */
  pattern?: string
  /** A field-level rule the server applies ('withheld_unless:access_manager'). Informational here. */
  policy?: string
}

export type StatusDescriptor = { value: string; label: string; category: StatusCategory; intent?: DescriptorIntent }

/** Checks before a move or action: step-up sign-in, the label shown still holds, the template release check, a policy decision only. */
export type VerifyKind = 'step_up' | 'shown_label' | 'release_check' | 'policy'

export type TransitionDescriptor = {
  id: string
  label: string
  icon?: string
  intent?: DescriptorIntent
  from: string[]
  to: string
  /** The policy action the server checks. */
  permission: string
  ask?: FieldDescriptor[]
  confirm?: string
  verify?: VerifyKind
  /** A second person must approve; the record waits in an awaiting state. */
  approval?: { permission?: string; not_requester?: boolean }
  /** Offer it on each row of a list (SourceCollection), not only on the record's page. Not offered there when it has `ask`. */
  list?: boolean
}

export type ActionDescriptor = {
  id: string
  label: string
  icon?: string
  intent?: DescriptorIntent
  permission: string
  /** Ask why, in recorded words of at least `min` characters. */
  confirm?: { reason?: { min?: number } }
  ask?: FieldDescriptor[]
  verify?: VerifyKind
  note?: string
  /** Offer it on each row of a list (SourceCollection), not only on the record's page. Not offered there when it has `ask`. */
  list?: boolean
}

/** Where a record's label comes from (see the README's label rules). */
export type LabelRule = 'own' | 'inherit' | 'derived' | 'self' | 'scope' | 'subject' | 'open_content' | 'none'

export type KindPolicy = {
  label: LabelRule
  /** For inherit: the relation followed. */
  from?: string
  /** A record the person may not see answers 404, exactly like one that doesn't exist. */
  hidden?: 'not_found'
  comments?: boolean
  readonly?: boolean
  field_policy?: string
  note?: string
}

/**
 * What schemaFromDescriptor needs: a kind without the ontology's policy and
 * permissions. A KindDef is one.
 */
export type RecordDescriptor = {
  label: string
  plural: string
  icon?: string
  title: FieldDescriptor
  /** A pattern for the short code ('{project.key}-{n}'). Informational. */
  code?: string
  fields: FieldDescriptor[]
  status?: { field: string; values: StatusDescriptor[] }
  transitions?: TransitionDescriptor[]
  actions?: ActionDescriptor[]
  versioned?: boolean
  sort?: { key: string; desc?: boolean }
  tabs?: string[]
}

/** A kind of record in the ontology. */
export type KindDef = RecordDescriptor & {
  /** Which layer of the platform it belongs to (a key of the document's `layers`). */
  layer: string
  /** A core kind: other namespaces may extend it but not change it. */
  system?: boolean
  /** Adds fields, relations and actions to another namespace's kind; never changes its policy. */
  extends?: string
  /** Where records live: an owning service, or the Ledger store. */
  source?: { service?: string; contract?: string; store?: 'ledger' }
  /** The policy action per verb: list, view, create, edit, and the kind's own. */
  permissions: Record<string, string>
  policy: KindPolicy
}

export type Cardinality = '1:1' | '1:N' | 'N:1' | 'N:N'

/** How labels move along an edge. An edge is visible only when both ends are. */
export type EdgeLabelRule = 'source_is_label' | 'target_dominates_source' | 'reader_label_rises' | 'target_label_is_source_label'

export type RelationDef = {
  inverse: string
  label: string
  inverseLabel: string
  /** Kind ids, or '*' for any kind. */
  from: string[]
  to: string[]
  cardinality: Cardinality
  /** Hierarchical: walked by roll-up, child to parent. */
  rollup?: boolean
  /** A data-flow edge drawn on lineage graphs (LineageGraph). */
  lineage?: boolean
  /** The edge is itself a record of this kind (a membership). */
  via?: string
  label_rule?: EdgeLabelRule
}

/** One `noodle.ontology/1` document: a namespace's kinds and relations. */
export type OntologyDocument = {
  $schema?: string
  ontology: 'noodle.ontology/1'
  namespace: string
  version: string
  owner?: string
  description?: string
  /** Other namespaces this one relates to, with a version range. */
  requires?: Record<string, string>
  layers?: Record<string, { label: string }>
  kinds: Record<string, KindDef>
  relations: Record<string, RelationDef>
}
