/**
 * Icons named in ontology documents (lucide names, kebab case), mapped to
 * the components Noodle already bundles. A name not here falls back to a
 * plain shape; an app adds its own with `schemaFromDescriptor(…, { icons })`.
 */
import {
  Archive, Badge, Bell, Box, Camera, Check, ClipboardList, Columns3, Database, File, FileBadge, FileChartColumn, FileCheck, Folder, FolderInput, FolderKanban,
  GitBranch, GitCommit, Inbox, Key, LayoutTemplate, NotebookPen, Play, Plug, ScrollText, Server, Shield, Siren, SquareTerminal, Table, Tag, User, Users, Waves,
  Workflow, Wrench, type LucideIcon,
} from 'lucide-react'

export const ONTOLOGY_ICONS: Record<string, LucideIcon> = {
  archive: Archive, badge: Badge, bell: Bell, box: Box, camera: Camera, check: Check, 'clipboard-list': ClipboardList, columns: Columns3, database: Database,
  file: File, 'file-badge': FileBadge, 'file-chart-column': FileChartColumn, 'file-check': FileCheck, folder: Folder, 'folder-input': FolderInput,
  'folder-kanban': FolderKanban, 'git-branch': GitBranch, 'git-commit': GitCommit, inbox: Inbox, key: Key, 'layout-template': LayoutTemplate,
  'notebook-pen': NotebookPen, play: Play, plug: Plug, 'scroll-text': ScrollText, server: Server, shield: Shield, siren: Siren,
  'square-terminal': SquareTerminal, table: Table, tag: Tag, user: User, users: Users, waves: Waves, workflow: Workflow, wrench: Wrench,
}

/** The icon for a lucide name, from the app's own map first, then Noodle's; a box when neither has it. */
export const iconByName = (name: string | undefined, extra?: Record<string, LucideIcon>): LucideIcon => (name ? (extra?.[name] ?? ONTOLOGY_ICONS[name] ?? Box) : Box)
