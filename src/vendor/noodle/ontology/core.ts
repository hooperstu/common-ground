/**
 * The platform's core ontology: namespace `core`, the kinds and relations
 * Noodle Platform serves (access, Soup, Studio, Reports, Ops, Audit). A copy
 * of analysis-stack-app `contracts/ontology/core.ontology.json`, served there
 * at `GET /api/records/v1/ontology`.
 *
 * Opt-in: this is about 100 KB of JSON, so it is not exported from
 * `src/ds/index.ts`. Import it where it is needed:
 *   import { CORE_ONTOLOGY } from './ds/ontology/core'
 *
 * @opt-in
 */
import type { OntologyDocument } from './types'
import core from './core.ontology.json'

export const CORE_ONTOLOGY = core as unknown as OntologyDocument
