/**
 * Noodle's Mermaid kit: an opt-in entry, not part of the main index, because
 * it needs the `mermaid` npm package (MIT). Apps that use it install
 * `mermaid` and import from here:
 *
 *   import { MermaidDiagram } from './vendor/noodle/mermaid'
 *   <Whiteboard mermaid={() => import('./vendor/noodle/mermaid')} … />
 *
 * `mermaid` itself still loads on first use, in its own chunks.
 */
export { MermaidDiagram, MermaidImportDialog, MermaidExportDialog, type MermaidDiagramProps } from './MermaidDiagram'
export {
  mermaidToBoard, boardToMermaid, renderMermaidSvg, insertMermaidSvg, withCspSafeStyles, mermaidThemeVariables, mermaidLabelText, loadMermaid, MERMAID_CLASSES,
  type MermaidImport, type MermaidExport, type MermaidKind,
} from './mermaid'
