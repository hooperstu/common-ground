import { plan, type PlanInput } from './planner'

self.onmessage = (e: MessageEvent<PlanInput>) => self.postMessage(plan(e.data))
