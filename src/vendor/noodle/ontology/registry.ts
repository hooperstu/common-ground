/**
 * The ontology registry (FB-037): namespaces' documents merged into one set
 * of kinds and relations. `core` is the platform's; each app registers its
 * own (soup, work, know…). A kind with `extends` adds fields, actions and tabs
 * to another namespace's kind without changing it or its policy.
 */
import type { RecordSchema } from '../record/types'
import { schemaFromDescriptor, type SchemaFromDescriptorOptions } from '../data/descriptor'
import type { KindDef, OntologyDocument, RelationDef } from './types'

export const ONTOLOGY_FORMAT = 'noodle.ontology/1'

/** A kind as registered: its definition with what other namespaces added, and who owns it. */
export type RegisteredKind = KindDef & { id: string; namespace: string; extendedBy: string[] }
export type RegisteredRelation = RelationDef & { id: string; namespace: string }

/** One relation as seen from a kind: outgoing (this kind is `from`) or incoming. */
export type KindRelation = { id: string; direction: 'out' | 'in'; label: string; kinds: string[]; relation: RegisteredRelation }

export type Ontology = {
  namespaces: { namespace: string; version: string }[]
  kinds: Record<string, RegisteredKind>
  relations: Record<string, RegisteredRelation>
  layers: Record<string, { label: string }>
  kind(id: string): RegisteredKind | undefined
  /** Every relation touching a kind, both ways, with the label read from that side. '*' ends match any kind. */
  relationsOf(kindId: string): KindRelation[]
  /** The relations marked `lineage`: the edges LineageGraph draws. */
  lineage(): RegisteredRelation[]
}

const KIND_ID = /^[a-z][a-z0-9-]*\.[a-z][a-z0-9_]*$/

/** What is wrong with one document on its own (an empty list when nothing is). Cross-document checks are in createOntology. */
export function validateOntology(doc: OntologyDocument): string[] {
  const out: string[] = []
  if (doc.ontology !== ONTOLOGY_FORMAT) out.push(`ontology must be "${ONTOLOGY_FORMAT}"`)
  if (!/^[a-z][a-z0-9-]*$/.test(doc.namespace ?? '')) out.push(`namespace "${doc.namespace}" must be lower case words`)
  if (!/^\d+\.\d+\.\d+$/.test(doc.version ?? '')) out.push(`version "${doc.version}" must be MAJOR.MINOR.PATCH`)
  for (const [id, k] of Object.entries(doc.kinds ?? {})) {
    if (!KIND_ID.test(id)) out.push(`kind "${id}" must be namespace.name`)
    // The platform's core namespace holds kinds of every layer (access.*, soup.*); an app's kinds start with its own name.
    else if (doc.namespace !== 'core' && !id.startsWith(`${doc.namespace}.`)) out.push(`kind "${id}" is outside namespace "${doc.namespace}"`)
    const keys = new Set(k.fields.map((f) => f.key))
    if (keys.size !== k.fields.length) out.push(`kind "${id}" repeats a field key`)
    if (k.status) {
      if (!keys.has(k.status.field)) out.push(`kind "${id}" status field "${k.status.field}" is not one of its fields`)
      const values = new Set(k.status.values.map((v) => v.value))
      for (const t of k.transitions ?? []) {
        for (const f of t.from) if (!values.has(f)) out.push(`kind "${id}" transition "${t.id}" starts from unknown status "${f}"`)
        if (!values.has(t.to)) out.push(`kind "${id}" transition "${t.id}" ends in unknown status "${t.to}"`)
      }
    }
  }
  return out
}

/**
 * Merges documents into one registry. Throws on a document that fails
 * validateOntology, a namespace registered twice, a relation to an unknown
 * kind, or an `extends` of a kind nobody registered.
 */
export function createOntology(docs: OntologyDocument[]): Ontology {
  const kinds: Record<string, RegisteredKind> = {}
  const relations: Record<string, RegisteredRelation> = {}
  const layers: Record<string, { label: string }> = {}
  const seen = new Set<string>()
  const extensions: { id: string; kind: KindDef; namespace: string }[] = []
  for (const doc of docs) {
    const problems = validateOntology(doc)
    if (problems.length) throw new Error(`Ontology ${doc.namespace}: ${problems.join('; ')}`)
    if (seen.has(doc.namespace)) throw new Error(`Ontology namespace "${doc.namespace}" is registered twice`)
    seen.add(doc.namespace)
    Object.assign(layers, doc.layers)
    for (const [id, k] of Object.entries(doc.kinds)) {
      if (k.extends) extensions.push({ id, kind: k, namespace: doc.namespace })
      else if (kinds[id]) throw new Error(`Kind "${id}" is registered by ${kinds[id].namespace} and ${doc.namespace}`)
      else kinds[id] = { ...k, id, namespace: doc.namespace, extendedBy: [] }
    }
    for (const [id, r] of Object.entries(doc.relations)) {
      if (relations[id]) throw new Error(`Relation "${id}" is registered by ${relations[id].namespace} and ${doc.namespace}`)
      relations[id] = { ...r, id, namespace: doc.namespace }
    }
  }
  for (const { id, kind, namespace } of extensions) {
    const base = kinds[kind.extends!]
    if (!base) throw new Error(`Kind "${id}" extends "${kind.extends}", which no namespace registers`)
    const keys = new Set(base.fields.map((f) => f.key))
    kinds[base.id] = {
      ...base,
      fields: [...base.fields, ...kind.fields.filter((f) => !keys.has(f.key))],
      actions: [...(base.actions ?? []), ...(kind.actions ?? [])],
      tabs: [...(base.tabs ?? []), ...(kind.tabs ?? []).filter((t) => !base.tabs?.includes(t))],
      extendedBy: [...base.extendedBy, namespace],
    }
  }
  for (const r of Object.values(relations))
    for (const k of [...r.from, ...r.to]) if (k !== '*' && !kinds[k]) throw new Error(`Relation "${r.id}" names unknown kind "${k}"`)

  const matches = (list: string[], kindId: string) => list.includes('*') || list.includes(kindId)
  return {
    namespaces: docs.map((d) => ({ namespace: d.namespace, version: d.version })),
    kinds,
    relations,
    layers,
    kind: (id) => kinds[id],
    relationsOf(kindId) {
      const out: KindRelation[] = []
      for (const r of Object.values(relations)) {
        if (matches(r.from, kindId)) out.push({ id: r.id, direction: 'out', label: r.label, kinds: r.to, relation: r })
        if (matches(r.to, kindId)) out.push({ id: r.inverse, direction: 'in', label: r.inverseLabel, kinds: r.from, relation: r })
      }
      return out
    },
    lineage: () => Object.values(relations).filter((r) => r.lineage),
  }
}

/** A RecordSchema for a registered kind (with what other namespaces added). Throws for an unknown kind. */
export function schemaFromKind<R>(ontology: Ontology, kindId: string, opts: SchemaFromDescriptorOptions<R> = {}): RecordSchema<R> {
  const k = ontology.kind(kindId)
  if (!k) throw new Error(`Unknown kind "${kindId}"`)
  return schemaFromDescriptor<R>(k, { kind: kindId, ...opts })
}

/** A record's global id: `<kind>:<local>` ('soup.table:raw.ais_positions'), also its URL and audit subject. */
export const entityId = (kind: string, local: string) => `${kind}:${local}`

/** The kind and local id of an entity id, or null when it isn't one. */
export function parseEntityId(id: string): { kind: string; local: string } | null {
  const i = id.indexOf(':')
  if (i < 0) return null
  const kind = id.slice(0, i)
  return KIND_ID.test(kind) && i < id.length - 1 ? { kind, local: id.slice(i + 1) } : null
}
