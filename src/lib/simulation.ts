import { ALGORITHMS, consume, createState, roll, type AlgoId, type LimiterState } from './limiters'

export const TICK_MS = 100
const MAX_DECISIONS = 40

export interface Decision {
  seq: number
  t: number
  allowed: boolean
  /** For queued limiters: when an accepted request actually gets served. */
  servedAt?: number
}

export interface LimiterRun {
  state: LimiterState
  decisions: Decision[]
  allowed: number
  denied: number
}

export interface SimState {
  now: number
  seq: number
  runs: Record<AlgoId, LimiterRun>
}

export type SimAction = { type: 'tick'; count: number } | { type: 'request'; count: number } | { type: 'reset' }

const initialRuns = (now: number): Record<AlgoId, LimiterRun> => {
  const runs = {} as Record<AlgoId, LimiterRun>
  for (const a of ALGORITHMS) {
    runs[a.id] = { state: createState(a.id, now), decisions: [], allowed: 0, denied: 0 }
  }
  return runs
}

export const createSim = (): SimState => ({ now: 0, seq: 0, runs: initialRuns(0) })

/** Sends `count` identical requests at `now` through every limiter. */
function sendRequests(sim: SimState, count: number): SimState {
  const runs = { ...sim.runs }
  for (const a of ALGORITHMS) {
    let run = { ...runs[a.id], state: roll(runs[a.id].state, sim.now) }
    for (let i = 0; i < count; i++) {
      const result = consume(run.state, sim.now)
      run = {
        state: result.state,
        allowed: run.allowed + (result.allowed ? 1 : 0),
        denied: run.denied + (result.allowed ? 0 : 1),
        decisions: [...run.decisions, { seq: sim.seq + i, t: sim.now, allowed: result.allowed, servedAt: result.servedAt }].slice(-MAX_DECISIONS),
      }
    }
    runs[a.id] = run
  }
  return { ...sim, seq: sim.seq + count, runs }
}

export function simReducer(sim: SimState, action: SimAction): SimState {
  switch (action.type) {
    case 'tick': {
      const advanced = { ...sim, now: sim.now + TICK_MS }
      return sendRequests(advanced, action.count)
    }
    case 'request':
      return sendRequests(sim, action.count)
    case 'reset':
      return createSim()
  }
}
