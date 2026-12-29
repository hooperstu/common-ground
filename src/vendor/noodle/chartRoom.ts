import type { EChartsOption } from 'echarts'

/**
 * The least height an option can be read at, in px, for charts whose rows or panels set it (one bar per
 * risk, one small chart per unit). Kept beside the option, not in it: ECharts never sees it. Chart draws
 * the option at least this tall, whatever `height` it was given.
 */
const ROOM = new WeakMap<object, number>()

export function needsHeight(option: EChartsOption, px: number): EChartsOption {
  if (px > 0) ROOM.set(option, Math.ceil(px))
  return option
}

export const heightNeeded = (option: EChartsOption): number => ROOM.get(option) ?? 0
