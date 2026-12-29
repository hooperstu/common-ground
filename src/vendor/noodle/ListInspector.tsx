import type { ReactNode } from 'react'
import { MousePointerClick } from 'lucide-react'
import { Columns } from './Layout'
import { NonIdealState } from './Callout'
import { Panel } from './Panel'

export type ListInspectorProps = {
  /** The list: a Table or List whose rows select. */
  children: ReactNode
  /** The picked row's details: a Panel titled with its name. Nothing while no row is picked. */
  inspector?: ReactNode
  /** The empty panel's title: what one row is ("Event"). */
  title: string
  /** How to pick one ("Select an event in the list to see everything recorded about it."). */
  pick: string
  /** Accessible name of the side region. Default "Details". */
  label?: string
}

/**
 * A list with the picked row's details beside it (the Selection and inspection pattern): the list
 * stays in view and usable, and with nothing picked the panel says how to pick.
 */
export function ListInspector({ children, inspector, title, pick, label = 'Details' }: ListInspectorProps) {
  return (
    <Columns side="end" sideWidth="md">
      <Columns.Main>{children}</Columns.Main>
      <Columns.Side label={label} sticky>
        {inspector || <Panel fit title={title}><NonIdealState icon={MousePointerClick} title="Nothing selected" description={pick} /></Panel>}
      </Columns.Side>
    </Columns>
  )
}
