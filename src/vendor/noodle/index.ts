/**
 * Noodle design system. Import everything from here:
 *
 *   import { Button, Panel, Tag } from './ds'
 *
 * See src/ds/README.md for the rules, and #/design in the app for the gallery.
 */
export type { Intent, ActionIntent } from './intent'
export { Button, IconButton, ButtonGroup, type ButtonProps, type ButtonVariant, type ButtonSize } from './Button'
export { TextInput, TextArea, NumberInput, DateInput, Field, fieldBox, type ControlSize } from './Input'
export { EditableText, type EditableTextProps } from './EditableText'
export { DateRangeButton, DAY_RANGE_PRESETS, ANY_DATE, dayRangeLabel, inDayRange, type DateRangeButtonProps, type DayRange, type DayRangePreset } from './DateRange'
export { FileInput } from './FileInput'
export { ColourInput, toHex, type ColourInputProps } from './ColourInput'
export { useFilePicker, UploadButton, DropZone, queueFiles, sortFiles, dragHasFiles, type FilePicker, type FilePickerOptions, type UploadButtonProps, type DropZoneProps, type QueuedFile } from './FilePicker'
export { Checkbox, Switch, RadioGroup, Radio } from './Toggles'
export { Slider, RangeSlider, sliderRange, sliderValueText, nextPlayValue, type SliderProps, type RangeSliderProps, type SliderMark } from './Slider'
export { TimeRangePicker, useTimeWindow, useAutoRefresh, type TimeRangePickerProps } from './TimeRange'
export {
  TIME_RANGE_PRESETS, REFRESH_INTERVALS, parseTimePoint, resolveTimeRange, absoluteTimeRange, shiftTimeRange, zoomOutTimeRange, formatTimePoint, timeRangeLabel,
  isRelativeTime, isRelativeRange, localTimeZone, timeWindowToParams, timeWindowFromParams,
  type TimeRange, type TimeRangePreset, type RefreshInterval, type TimeWindow,
} from './timeWindow'
export { SegmentedControl, ToggleGroup, type ToggleOption, type ToggleSize } from './ToggleGroup'
export { Tag, Kbd, Swatch, Legend, type LegendItem, type LegendMark } from './Tag'
export { Callout, NonIdealState } from './Callout'
export { HelpProvider, InfoLink, useHelp, FeatureBadge, type HelpTopic } from './Help'
export { Disclosure, DisclosureGroup, openDisclosure, type DisclosureProps } from './Disclosure'
export { Spinner, ProgressBar } from './Spinner'
export { DataBar, dataBarPercent, type DataBarProps, type DataBarIntent } from './DataBar'
export { SaveStatus, type SaveState } from './SaveStatus'
export { safeStorage, storageAvailable } from './storage'
export { UnsavedChangesBar, type UnsavedChangesBarProps } from './UnsavedChangesBar'
export { Video, type VideoCaptions } from './Video'
export { Tooltip, TooltipProvider, Truncated, isTextCut } from './Tooltip'
export { Panel, PanelHeader, PanelResizeHandle, Toolbar, Divider, PanelGroup, ResizablePanel, SplitPane, usePanelRef, type ResizablePanelHandle } from './Panel'
export type { RecordHeading } from './recordHeading'
export { List, PropertyList, type ListProps, type ListPair } from './List'
export {
  Popover, Menu, ContextMenu, MenuItem, MenuCheckboxItem, MenuRadioGroup, MenuRadioItem, MenuSeparator, MenuLabel, Submenu,
  Select, type SelectItem, Combobox, type ComboboxItem, Dialog, DialogActions, Drawer, ConfirmDialog, type ConfirmReason, Tabs, TabPanel,
} from './Overlays'
export { MultiSelect } from './MultiSelect'
export { TimeInput } from './TimeInput'
export { TimeZoneSelect } from './TimeZoneSelect'
export { ToastProvider, useToast } from './Toast'
export { Logo, LogoMark, type LogoGlyph } from './Logo'
export { Backdrop, BackdropClear, type BackdropClearProps, type BackdropProps, type BackdropPattern, type BackdropFade } from './Backdrop'
export { Pagination, type PaginationProps } from './Pagination'
export { Table, useContainerWidth, type TableColumn, type TableSort, type TableSelection } from './Table'
export { ListToolbar, type ListSearch } from './ListToolbar'
export { FilterMenu, FilterChips, type FilterField, type FilterToggle } from './FilterMenu'
export { useTheme, useDensity, useSize, initTheme, useBrand, useHighContrast, type Theme, type Density, type ThemeDefaults } from './theme'
export { BRANDS, BRAND_BY_ID, brandTokens, brandSelector, DEFAULT_FONT, type Brand, type BrandId, type BrandPalette, type BrandChart } from './tokens'
export { Chart, ChartFigure, referenceLine, useChartColors, chartToImage, chartTable, type ChartOption, type ChartInstance, type ChartColors, type ChartImageOptions, type ChartTableData, type ChartTableCell } from './Chart'
export { ChartChoice, chosenMark, CHART_FADE } from './ChartChoice'
export { Map, geojsonByZoom, choroplethBands, timelineFilter, inTimeline, type MapTimeline, type MapInstance, type MapStyle, type MapData, type MapChoropleth, type MapPoints, type MapLayer, type GeoJSONByZoom } from './Map'
export { classBreaks, valueBands, rampColors, categoryColors, greatCircle, arcsOf, layerKey, buildLayer, parseHit, type MapLayerSpec, type MapAreasLayer, type MapPointsLayer, type MapLinesLayer, type MapArcsLayer, type MapHeatLayer, type MapHit, type MapBand, type MapClassMethod, type MapLayerData, type MapLayerKey } from './mapLayers'
export { worldCountries, basemapStyle, basemapColors, resolveMapStyle, htmlLabels, BASEMAP_LAYERS, streetsStyle, streetsStyleFrom, streetColors, streetNames, sameOriginTiles, STREET_LAYERS, STREET_SCHEMAS, MAJOR_ROAD_CLASSES, BUILT_UP_CLASSES, PLACE_NAMES, type StreetsStyle, type StreetTilesOptions, type StreetSchema, type StreetColors, type WorldCountries, type BasemapColors, type HtmlLabelOptions } from './mapStyle'
export { chartColors, chartFontSize, textScale, contrastRatio, textOn, echartsTheme } from './chartTheme'
// The theme kit (checkContrast, brandCss, …) is an opt-in entry, './themeKit': it needs culori, a
// build-time package, so it stays out of the runtime index.
export { Background, BackgroundChoices, BackgroundPicker, usePersonalBackground, PERSONAL_BACKGROUND_KEY, imageToBackground, backgroundName, BACKGROUND_TONES, BACKGROUND_IMAGE_MAX, BACKGROUND_UPLOAD_LIMIT, type BackgroundSpec, type BackgroundTone } from './Background'
export { CodeEditor } from './CodeEditor'
export { CodeBlock, type CodeBlockProps, type CodeBlockLanguage } from './CodeBlock'
export { Notebook, OutputView, KernelStatus, DEFAULT_RENDERERS, MIME_ORDER, TABLE_MIME, type NotebookProps, type NotebookCell, type NotebookCellType, type NotebookCellApi, type NotebookPanel, type NotebookCellKind, type NotebookCellState, type NotebookOutput, type NotebookTable, type NotebookVariable, type OutputRenderer, type KernelState, type NotebookInputRequest, type NotebookReadOnly, type NotebookPanelSize, type NotebookDrop, NOTEBOOK_TAGS, cellTagsOf } from './Notebook'
// Notebook outputs (FB-041): CSP-safe HTML, terminal text, display updates, charts, long output
export { CHART_MIME, MAX_OUTPUT_LINES, OutputsWithheld, type NotebookChart } from './OutputView'
export { SafeHtml, sanitiseHtml, type SafeHtmlNode, type SanitisedHtml } from './SafeHtml'
export { AnsiText, ansiLines, foldConsole, joinStream, stripAnsi, type AnsiSpan, type AnsiColour } from './ansi'
export { appendOutput, clearOutputs, applyUpdate, limitOutputs, type OutputState } from './notebookOutputs'
export { plotlyToChart, PLOTLY_MIME, type PlotlyFigure, type PlotlyChart } from './plotly'
export { RunProgress, type RunProgressProps, type RunProgressStatus } from './RunProgress'
export { Terminal, terminalCellClass, type TerminalProps, type TerminalState, type TerminalCursor } from './Terminal'
export { createTerminalScreen, snapTerminalColour, terminalKeyBytes, terminalPasteBytes, terminalText, terminalFit, type TerminalModel, type TerminalScreen, type TerminalScreenOptions, type TerminalLine, type TerminalCell, type TerminalStyle, type TerminalModes, type TerminalPoint, type TerminalKeyEvent } from './terminalScreen'
export { ParameterForm, validateParameters, parameterValue, type ParameterDef, type ParameterKind, type ParameterValue } from './ParameterForm'
export { toIpynb, fromIpynb, cellsFromText, type Ipynb } from './notebookFormat'
export { DiffView, MergeView, type DiffFile, type DiffMode, type DiffViewProps, type MergeFile, type MergeResult, type MergeViewProps } from './Diff'
export { diffLines, diffStats, diffBlocks, merge3, applyMerge, conflictCount, splitLines, type DiffLine, type DiffBlock, type MergeChunk, type MergeResolution } from './textDiff'
export { parsePatch, splitPatch, patchStats, patchGaps, type ParsedPatch, type PatchHunk, type DiffFileStatus } from './patch'
export { cspNonce } from './csp'
export { STATUS, STATUS_WORDS, STATUS_GROUPS, STATUS_ALIASES, STATUS_SERIES, StatusTag, statusMeta, statusWord, tokenHex, type StatusWord, type StatusMeta, type StatusGroup } from './status'
export { RagTag, RAG_RATINGS, type RagRating } from './rag'
export { SEVERITIES, SEVERITY, SEVERITY_ALIASES, SeverityTag, severityWord, severityRank, highestSeverity, type Severity, type SeverityMeta } from './severity'
export type { CodeEditorProps, CodeLanguage, CodeTokenizer, CodeToken, CodeTokenKind, CodeCompletionContext, CodeCompletion, CodeEditorHandle, CodeSignatureContext, CodeSignature } from './CodeEditor'
export { Stat, StatGroup, Sparkline } from './Stat'
export { DashboardGrid, DashboardTile, dashboardLayout, moveTile, type DashboardTileSize, type DashboardLayoutItem, type DashboardArrange } from './Dashboard'
export { HeatCell, heatStep, type HeatCellProps } from './HeatCell'
export { FlameGraph, type FlameGraphProps, type FlameNode } from './FlameGraph'
export * as reportkit from './reportkit/index.ts'
export { MarkingBanner, MarkingTag, markingText, markingIntent, markingTone, markingRank, highestMarking, setMarkingScheme, markingScheme, UK_MARKING_SCHEME, MARKING_INTENT, MARKING_ICON, MARKING_LEVELS, MARKING_SOLID, MARKING_TONE, MARKING_TONE_ICON, type MarkingLevel, type MarkingScheme, type MarkingTone } from './MarkingBanner'
export { Link, type LinkRenderProps } from './Link'
export { NavigateProvider, useNavigateFn, isRoutableClick, routeClick, type NavigateFn } from './navigate'
export { DownloadProvider, DownloadLink, useDownload, useDownloadHandler, useDownloadsOff, saveBlob, type DownloadHandler, type DownloadResult } from './download'
export { usePrint, PrintButton } from './print'
export { Page } from './Page'
export {
  Stack, Inline, Grid, GridItem, Columns, ColumnsMain, ColumnsSide, Center, gridColumnClasses, useCssVars, type CssVars,
  type StackProps, type InlineProps, type GridProps, type GridColumns, type GridCols, type ColumnsProps, type ColumnsSideWidth,
  type LayoutGap, type LayoutPad, type LayoutAlign, type LayoutJustify, type LayoutBreakpoint, gridTracks, type GridTrack, type LayoutHeight, type BoxText,
} from './Layout'
export { Text, Heading, VisuallyHidden, Announce, DataText, DATA_TEXT, textClasses, type DataSeries, type TextProps, type TextKind, type TextSize, type TextTone, type TextWeight, type TextWrap, type HeadingLevel } from './Text'
export { Identifier, type IdentifierProps } from './Identifier'
export { Image, type ImageProps, type ImageAspect } from './Image'
export { Form, Fieldset, type FormProps } from './Form'
export { EventTimeline, type EventTimelineItem } from './EventTimeline'
export { Board, type BoardCard, type BoardColumn } from './Board'
export { StandalonePage, type StandalonePageProps, type StandalonePageWidth } from './StandalonePage'
export { LeaveGuard, useLeaveGuard, type LeaveGuardOptions, type LeaveGuardApi } from './LeaveGuard'
export { Workspace, workspaceDescendants, workspaceNameProblem, type WorkspaceProps, type WorkspaceFile, type WorkspaceFileKind, type WorkspaceState, type WorkspaceCompartment, type WorkspaceKernel, type WorkspacePanel, type WorkspaceView } from './Workspace'
export {
  WORKSPACE_MAX_SPLITS, addWorkspaceTab, closeWorkspaceGroup, isWorkspaceLayout, moveWorkspaceTab, reconcileWorkspaceLayout, removeWorkspaceTab,
  resizeWorkspaceSplit, singleWorkspaceLayout, splitWorkspaceGroup, tidyWorkspaceLayout, updateGroup as updateWorkspaceGroup, workspaceActiveDocument,
  workspaceGroups, workspaceNodeId, workspaceOpenDocuments,
  type WorkspaceGroup, type WorkspaceLayout, type WorkspaceLayoutNode, type WorkspaceSplit, type WorkspaceSplitSide,
} from './workspaceLayout'
export {
  ErrorPage, ResourceState, MaintenanceBanner, AccessEnded, AccessEnding, ACCESS_ENDING_WORDS, StepUpPrompt, problemKind, PROBLEM_WORDS, PANEL_PROBLEM_WORDS, ACCESS_ENDED_WORDS, STEP_UP_WORDS,
  type ProblemKind, type StateWords, type ErrorPageProps, type Resource, type ResourceStateProps, type AccessEndedReason, type AccessEndingProps,
} from './PageStates'
export { QRCode, encodeQR } from './QRCode'
export { Frame, type FrameHeightMessage } from './Frame'
export { FilePreview, fileKind, type FilePreviewKind } from './FilePreview'
export { Tree, type TreeNode, type TreeHandle, type TreeSelectionMode } from './Tree'
export { Markdown, parseMarkdown, safeUrl, MARKDOWN_MACROS, type MarkdownComponents, type MarkdownBlock, type MarkdownMacro } from './Markdown'
export { AppShell, AppBar, NavList, useAppShell, type NavItem, type AppSwitcherItem } from './AppShell'
export { AppLauncher, ContainerSwitcher, NavHeading, type LauncherApp, type LauncherLink, type ContainerItem } from './AppLauncher'
export { CountBadge } from './CountBadge'
export { DataGrid, exportCsv, toTsv, defuseCell, downloadText, type DataGridColumn, type DataGridProps, type DataGridFilter, type DataGridFilterValue, type DataGridValue } from './DataGrid'
export { CommandPalette, CommandPaletteTrigger, type CommandAction, type CommandGroup } from './CommandPalette'
export { usePageCommands } from './pageCommands'
export { ShortcutsDialog, type ShortcutGroup } from './ShortcutsDialog'
export { useShortcuts, shortcutText, type Shortcut } from './shortcuts'
export { SectionNav, type NavSection } from './SectionNav'
export { Timeline } from './Timeline'
export { VersionTag, versionChange, nextVersions, VERSION_CHANGES, type VersionChange } from './VersionTag'
export type { TimelineItem, TimelineState } from './Timeline'
export { DocumentFrame, type DocumentFrameProps, type DocumentSection } from './DocumentFrame'

// ---- The record system: schemas, field kinds and page templates -------------
export { RecordPage, useActionRunner, type RecordPageProps, type RecordTab, type RecordMarkdown, type ActionRunnerOptions } from './record/RecordPage'
export { Collection, NO_FILTERS, LARGE_COLLECTION, recordCount, type CollectionProps, type CollectionView, type CollectionFilters, type CollectionLane, type CollectionQuickFilter, type CollectionColumn } from './record/Collection'
export { Backlog, type BacklogProps, type BacklogSection } from './record/Backlog'
export { SavedViews, viewMatches, defaultView, type SavedView, type SavedViewsConfig, type SavedViewsProps, type ViewState } from './record/views'
export { markedCsvFile, recordMarkingOf, markingSlug, fetchAllRows, EXPORT_LIMIT, type MarkedCsvFile } from './record/markedExport'
export { FormSteps, ErrorSummary, type FormStep, type FormStepsProps, type FormError, type ErrorSummaryProps } from './record/FormSteps'
export { CaptureForm, type CaptureFormProps, type CaptureFormError } from './record/CaptureForm'
export { FormBuilder, type FormBuilderProps } from './record/FormBuilder'
export { FormPreview, useFormPreviewSender, type FormPreviewProps } from './record/FormPreview'
export {
  FORM_FORMAT, CAPTURE_KINDS, CAPTURE_KIND_LABELS, SHOW_IF_OPS, validateDefinition, validateSubmission, visibleFields, visibleSections, acceptsFile, conditionHolds, cleanSubmission,
  compileDefinition, captureFieldDef, parseDefinition, exportDefinition, emptyDefinition, moveField,
  type FormDefinition, type CaptureSection, type CaptureField, type CaptureKind, type CaptureOption, type CaptureRecord, type ShowIf, type ShowIfOp, type DefinitionProblem,
} from './record/capture'
export type { ChosenBackground } from './record/backgrounds'
export { PageHeader, PageSection } from './record/PageHeader'
export { CommentThread } from './record/CommentThread'
export { useTransitions, TransitionButtons, transitionsFrom, type StepUpRequest, type RunOptions } from './record/transitions'
export { MarkdownDocument, Outline, markdownOutline, type OutlineHeading } from './record/Document'
export {
  FieldValue, FieldInput, fieldText, fieldCompare, fieldMatches, validateField, placementOf, SEARCH_OVER, isEditable, lockReason, withheld, isWithheld,
  WithheldValue, LockedValue, SchemaTable, DraftText, recordMarking, type FieldInputProps,
} from './record/fields'
export { formatBytes, formatDuration, parseDuration, cronText } from './format'
export { RUN_STATUSES } from './record/types'
export type {
  RecordSchema, FieldDef, FieldKind, FieldPlacement, FieldOption, FieldValueOf, ChecklistItem, RecordPatch, ChangeMeta, ChangeResult, AsyncChangeResult, RecordAction, RecordAsk, Transition, RelationGroup, ActivityEntry, CommentEntry,
  VersionValue, RunStatus, RunValue, MarkingValue, FileRef, SchemaColumn, Withheld, SecretValue, StatusCategory,
} from './record/types'
export { STATUS_CATEGORIES } from './record/types'
export { Avatar, initialsOf } from './Avatar'
export { DateTag } from './DateTag'
export { relativeTime, formatDate, formatDateTime, formatDay, formatWhen, needsYear, formatUtc, ClockContext, useNow } from './time'
export { tokenizeMarkdown } from './tokenizeMarkdown'
export { TemplateGallery, type TemplateItem, type TemplateGalleryProps } from './TemplateGallery'
export { ChartPicture, CHART_PICTURES } from './ChartPicture'
export { VisualBuilder, fitFields, type VisualKind, type VisualPart, type VisualDataset, type VisualColumn, type VisualValue, type VisualBuilderProps } from './VisualBuilder'
export { Palette, type PaletteItem, type PaletteProps } from './Palette'
export { CardGrid, sameOriginImage, type CardGridItem, type CardGridProps, type CardGridAspect } from './CardGrid'
export { PermissionMatrix, normalizePermissions, type PermissionSubject, type PermissionDef, type PermissionValue, type PermissionMatrixProps } from './PermissionMatrix'
export { Annotations, findTextRange, type Annotation, type AnnotationsProps } from './Annotations'
export { MarkdownEditor, MARKDOWN_COMMANDS, type MarkdownCommand, type MarkdownTrigger, type MarkdownTriggerItem, type MarkdownEditorProps } from './MarkdownEditor'

// ---- Work-management parts: roadmap, permission/transition grids, time, inbox ----
export { Gantt } from './Gantt'
export type { GanttRow, GanttDependency, GanttRange, GanttDates, GanttScale } from './Gantt'
export { Rota, resolveRota } from './Rota'
export type { RotaLayer, RotaShift, RotaSegment, RotaScale } from './Rota'
export { CampaignMap, layoutCampaignMap, campaignChain, CAMPAIGN_NODE_W, CAMPAIGN_NODE_H, CAMPAIGN_NARROW } from './CampaignMap'
export type { CampaignMapData, CampaignPhase, CampaignLine, CampaignPoint, CampaignStatus, CampaignLink, CampaignGate, CampaignGeometry } from './CampaignMap'
export { CheckMatrix, matrixKey, type MatrixRow, type MatrixColumn, type CheckMatrixSize } from './CheckMatrix'
export { TimeTracking, timeTrackingSummary, type WorkLogEntry, type TimeLogInput } from './TimeTracking'
export { NotificationList, groupNotifications, type NotificationItem, type NotificationFilter } from './NotificationList'
export { QueryBar } from './QueryBar'
export { parseQuery, matchQuery, completeQuery } from './query'
export type {
  QueryField, QueryFieldKind, QueryOperator, QueryValue, QueryNode, QueryError, QueryOrder, ParsedQuery, QueryContext, QueryCompletion, QueryCompletionItem,
} from './query'

// ---- Runs and schedules ------------------------------------------------------
export { ScheduleInput } from './ScheduleInput'
export { IntervalSelect, INTERVALS, intervalText, type IntervalSelectProps } from './IntervalSelect'
export { RunHistory, type RunEntry } from './RunHistory'
export { nextRuns } from './format'
export { TraceWaterfall, traceCriticalPath, formatTraceTime } from './TraceWaterfall'
export type { TraceSpan, TraceView } from './TraceWaterfall'

// ---- Chart builder ------------------------------------------------------------
export { ChartBuilder } from './ChartBuilder'
export { chartOption, suggestChart, inferFields, describeChart, boxStats, controlLimits, movingAverage, type ChartSpec, type ChartKind, type ChartAggregate, type ChartField, type ChartSpecColors } from './chartSpec'

// ---- Schema browser -------------------------------------------------------------
export { SchemaBrowser, profileColumns, type SchemaBrowserGroup, type SchemaBrowserTable, type SchemaBrowserColumn, type ColumnProfile } from './SchemaBrowser'

// ---- Canvas toolkits: the infinite canvas, pipeline graphs and whiteboards ---
export { Canvas, CANVAS_SHORTCUTS, nodeValueText, type CanvasProps, type CanvasNode, type CanvasNodeShape, type CanvasNodeValue, type CanvasEdge, type CanvasEdgeTone, type CanvasEdgeBadge, type CanvasEdgeFlow, type CanvasMarker, type CanvasRegion, type CanvasDoc, type CanvasViewport, type CanvasTool, type CanvasHandle, type CanvasNodeState, type CanvasPointerInfo } from './Canvas'
export { layeredLayout, topoWaves, cycleThrough, findPath, lineage, edgePath, viaPath, selfLoopPath, bendAt, alignRects, distributeRects, resizeBox, scaleRect, RESIZE_HANDLES, type ResizeHandle, type SignedBox, type Point, type Rect, type EdgeRoute, type EdgeAxis, type EdgeGeometry, type EdgePathOptions, type LayoutInput, type LayoutOptions, type LayoutDirection, type LayoutResult } from './canvasGeometry'
export { PipelineGraph, ASSET_KINDS, ASSET_STATUS, assetEdges, type PipelineGraphProps, type PipelinePanelContext, type PipelineAsset, type AssetKind, type AssetStatus, type AssetRun } from './PipelineGraph'
export { Whiteboard, WHITEBOARD_COLOURS, boardToJson, boardFromJson, whiteboardNode, whiteboardLabel, type WhiteboardProps, type WhiteboardBoard, type WhiteboardNode, type WhiteboardItem, type WhiteboardItemType, type WhiteboardColour, type WhiteboardTool, type WhiteboardAttach, type WhiteboardMermaidKit, whiteboardTextBox, type WhiteboardTextAlign, type WhiteboardTextValign } from './Whiteboard'

// ---- Data layer (FB-028): sources, hooks, adapters, descriptors ----------------
export {
  SourceError, SOURCE_ERROR_TEXT, isSourceError, isStepUpProblem, versionOf, can,
  type RecordSource, type RecordMeta, type ListQuery, type ListResult, type Facet, type SourceSort, type SourceErrorKind, type SourceEvent, type LiveState, type SourceCallOptions, type ActionInput,
  type PatchOptions, type Revision, type SourceProblem,
} from './data/source'
export {
  useCollection, useRecord, changeError,
  type CollectionState, type RecordState, type RecordConflict, type LiveInfo, type UseRecordOptions, type RecordDoneHandler, type RecordDoneContext,
} from './data/hooks'
export { useListFilters, listFiltersToParams, listFiltersFromParams, type ListFilters, type ListFiltersChange } from './data/address'
export { mockSource, type MockSource, type MockSourceOptions } from './data/mock'
export { httpSource, sourceFor, sameOriginBase, listParams, errorKindFor, type HttpSourceOptions, type SourceConfig } from './data/http'
export {
  schemaFromDescriptor, fieldFromDescriptor, actionsFromDescriptor, statusCategory,
  type DescribedRecord, type SchemaFromDescriptorOptions, type VerifyHooks,
} from './data/descriptor'

// ---- Ontology (FB-037): kinds and relations as data --------------------------------
export { createOntology, validateOntology, schemaFromKind, entityId, parseEntityId, ONTOLOGY_FORMAT, type Ontology, type RegisteredKind, type RegisteredRelation, type KindRelation } from './ontology/registry'
export { ONTOLOGY_ICONS, iconByName } from './ontology/icons'
export type {
  OntologyDocument, KindDef, RelationDef, RecordDescriptor, FieldDescriptor, OptionDescriptor, StatusDescriptor, TransitionDescriptor, ActionDescriptor,
  VerifyKind, KindPolicy, LabelRule, Cardinality, EdgeLabelRule, DescriptorIntent,
} from './ontology/types'

// ---- Soup: lists, compartments and live state ---------------------------------------
export { SourceCollection, listActionsFromDescriptor, type SourceCollectionProps, type SourceRowAction } from './soup/SourceCollection'
export { CompartmentFilter, compartmentFilterText, type CompartmentFilterProps } from './soup/CompartmentFilter'
// (soup-lists)

// ---- Soup: tables, snapshots, freshness, data as at, read set (soup-tables) ------------
// (soup-tables)
export { DataPreview, type DataPreviewProps } from './soup/DataPreview'
export { ColumnProfiles, profileColumn, type ColumnProfilesProps, type ColumnStats, type ColumnValueKind } from './soup/ColumnProfiles'
export { SnapshotList, SnapshotNotice, schemaDiffText, type Snapshot, type SnapshotListProps, type SnapshotNoticeProps } from './soup/SnapshotList'
export { Freshness, freshnessState, type FreshnessProps, type FreshnessState } from './soup/Freshness'
export { LiveStatus, type LiveStatusProps } from './soup/LiveStatus'
export { DataAsAt, type DataAsAtProps } from './soup/DataAsAt'
export { ReadSet, readSetMarking, type ReadSetProps, type ReadSetRow } from './soup/ReadSet'
export { StaleNotice, type StaleNoticeProps, type StaleTable } from './soup/StaleNotice'

// ---- Soup: lineage and quality (soup-lineage) ----------------------------------------
// (soup-lineage)
export { layoutLineage, lineageAround, cleanEdges, type LineageNode, type LineageEdge, type LineageKind, type LineageLayoutOptions, type LineageLayout, type PlacedLineageNode, type PlacedLineageEdge, type LineageAround } from './soup/lineageLayout'
export { LineageGraph, LINEAGE_KINDS, exportLineageSvg, type LineageGraphProps, type LineageSvgColours, type ExportLineageSvgOptions } from './soup/LineageGraph'
export { OutcomeStrip, OUTCOMES, outcomeText, outcomeSummary, type Outcome, type OutcomeItem, type OutcomeStripProps } from './soup/OutcomeStrip'

// ---- Soup: query console and logs (soup-query) ----------------------------------------
// (soup-query)
export { QueryConsole, markedCsv, catalogueCompletions, type QueryConsoleProps, type QueryResult, type QueryConsoleError, type QueryColumn, type QueryRow, type QueryHistoryEntry, type SavedQuery, type QueryCatalogueEntry } from './soup/QueryConsole'
export { LogViewer, parseLog, type LogViewerProps, type LogLine, type LogLevel } from './soup/LogViewer'

// ---- Soup: connections, credentials, dangerous actions (soup-connections) --------------
export { SecretInput, type SecretInputProps } from './soup/SecretInput'
// (soup-connections)
export { SECRET_CHECKS } from './soup/SecretInput'
export { CredentialCard, expiryState, type CredentialCardProps, type CredentialUser, type ExpiryState } from './soup/CredentialCard'
export { ConnectorCard, ConnectorGrid, CONNECTOR_TYPES, type ConnectorCardProps, type ConnectorGridProps, type ConnectorType } from './soup/ConnectorCard'
export { ConnectionTest, type ConnectionTestProps, type ConnectionTestResult, type ConnectionTestRecord } from './soup/ConnectionTest'
export { TypedConfirm, type TypedConfirmProps } from './soup/TypedConfirm'
export { ApprovalState, type ApprovalStateProps, type ApprovalPerson, type ApprovalRequest, type ApprovalDecision } from './soup/ApprovalState'

// ---- Soup: getting data in, data picker (soup-ingest) -----------------------------------
// (soup-ingest)
export { parseCsv, detectSchema, detectDelimiter, classifyValue, isNullish, type CsvDelimiter, type CsvProblem, type CsvParseResult, type ColumnType, type ColumnProblem, type DetectedColumn, type FileProblem, type DetectedSchema } from './soup/csv'
export { UploadQueue, type UploadItem, type UploadState, type UploadChecksum, type UploadQueueProps } from './soup/UploadQueue'
export { SchemaReview, compareSchema, normaliseType, COLUMN_TYPES, type LoadMode, type SchemaDiff, type SchemaReviewProps } from './soup/SchemaReview'
export { DataPicker, insertQueryText, QUERY_LANGUAGES, type QueryLanguage, type PickerTable, type PickerCompartment, type DataPickerProps } from './soup/DataPicker'
export { LiveProgress, type LiveProgressProps } from './LiveProgress'
export { lengthWords, elapsedWords, checkedWords, nextWords, stepsAt, stepWords, liveEnded, type LiveProgressState, type LiveProgressStep } from './liveWords'

/* Parts first written in Analysis Stack (CAT), FB-344 to FB-352. */
export { useFormProblems, type FormChecks, type FormProblems } from './FormProblems'
export { AddPerson, type AddPersonProps, type AddablePerson } from './AddPerson'
export { ListInspector, type ListInspectorProps } from './ListInspector'
export { ChangeTag, type Change } from './ChangeTag'
export { ParsedInput, parseList, showList } from './ParsedInput'
export { useListFilter, type ListFilter } from './useListFilter'
export { useUndoable, type Undo } from './undoable'
export { useInstantSave, InstantSaver, instantSaveProblem, type InstantSaveFn, type InstantSaveState } from './instantSave'
export { TimeWindowPicker, type TimeWindowPickerProps } from './TimeWindowPicker'

export { EditableValue, type EditableValueProps } from './EditableValue'
export { DecisionBar, type DecisionAction, type DecisionBarProps } from './DecisionBar'
