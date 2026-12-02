export const LIMIT = 5
export const WINDOW_MS = 5000
// Refill / leak rate expressed per millisecond so both algorithms allow LIMIT per WINDOW_MS.
const RATE_PER_MS = LIMIT / WINDOW_MS
// GCRA: each accepted request advances the TAT by one emission interval; the burst tolerance
// is LIMIT intervals, so LIMIT requests can arrive at once and the sustained rate is LIMIT per WINDOW_MS.
export const EMISSION_MS = WINDOW_MS / LIMIT
export const TOLERANCE_MS = WINDOW_MS

export type AlgoId =
  | 'fixed-window'
  | 'sliding-log'
  | 'sliding-counter'
  | 'token-bucket'
  | 'leaky-bucket'
  | 'gcra'

export type LimiterState =
  | { kind: 'fixed-window'; windowStart: number; count: number }
  | { kind: 'sliding-log'; timestamps: number[] }
  | { kind: 'sliding-counter'; currentStart: number; current: number; previous: number }
  | { kind: 'token-bucket'; tokens: number; last: number }
  | { kind: 'leaky-bucket'; level: number; last: number }
  | { kind: 'gcra'; tat: number }

export interface AlgorithmInfo {
  id: AlgoId
  name: string
  summary: string
  pros: string
  cons: string
}

export const ALGORITHMS: AlgorithmInfo[] = [
  {
    id: 'fixed-window',
    name: 'Fixed Window Counter',
    summary: 'Counts requests in fixed time buckets. Resets abruptly when each window ends.',
    pros: 'Very cheap: one counter per key.',
    cons: 'Bursts at window edges can let up to 2× the limit through.',
  },
  {
    id: 'sliding-log',
    name: 'Sliding Window Log',
    summary: 'Stores a timestamp for every accepted request and counts those in the last window.',
    pros: 'Perfectly accurate.',
    cons: 'Memory grows with the request volume.',
  },
  {
    id: 'sliding-counter',
    name: 'Sliding Window Counter',
    summary: 'Blends the previous and current window counts, weighted by how far into the window we are.',
    pros: 'Accurate enough with only two counters.',
    cons: 'It is an approximation, not exact.',
  },
  {
    id: 'token-bucket',
    name: 'Token Bucket',
    summary: 'A bucket holds up to LIMIT tokens and refills continuously. Each request spends one token.',
    pros: 'Allows short bursts while enforcing a steady average rate.',
    cons: 'Needs tuning of capacity and refill rate.',
  },
  {
    id: 'leaky-bucket',
    name: 'Leaky Bucket',
    summary: 'Requests fill a bucket that drains at a constant rate. Requests are rejected when it overflows.',
    pros: 'Smooths traffic into a constant output rate.',
    cons: 'Bursts are not allowed, so latency can rise if queued.',
  },
  {
    id: 'gcra',
    name: 'Generic Cell Rate Algorithm',
    summary: 'Tracks a single theoretical arrival time (TAT). A request is allowed while TAT stays within a burst tolerance of now.',
    pros: 'One timestamp per key, exact and smooth, and no periodic reset.',
    cons: 'Harder to reason about than a counter; the tolerance has to be set correctly.',
  },
]

export const createState = (id: AlgoId, now: number): LimiterState => {
  switch (id) {
    case 'fixed-window':
      return { kind: 'fixed-window', windowStart: windowStartOf(now), count: 0 }
    case 'sliding-log':
      return { kind: 'sliding-log', timestamps: [] }
    case 'sliding-counter':
      return { kind: 'sliding-counter', currentStart: windowStartOf(now), current: 0, previous: 0 }
    case 'token-bucket':
      return { kind: 'token-bucket', tokens: LIMIT, last: now }
    case 'leaky-bucket':
      return { kind: 'leaky-bucket', level: 0, last: now }
    case 'gcra':
      return { kind: 'gcra', tat: now }
  }
}

const windowStartOf = (now: number) => Math.floor(now / WINDOW_MS) * WINDOW_MS

/** Advances time-based state (window rollover, refill, leak) without consuming a request. */
export function roll(state: LimiterState, now: number): LimiterState {
  switch (state.kind) {
    case 'fixed-window': {
      const windowStart = windowStartOf(now)
      return windowStart === state.windowStart ? state : { ...state, windowStart, count: 0 }
    }
    case 'sliding-log':
      return { ...state, timestamps: state.timestamps.filter((t) => t > now - WINDOW_MS) }
    case 'sliding-counter': {
      const currentStart = windowStartOf(now)
      if (currentStart === state.currentStart) return state
      const isNextWindow = currentStart === state.currentStart + WINDOW_MS
      return {
        kind: 'sliding-counter',
        currentStart,
        current: 0,
        previous: isNextWindow ? state.current : 0,
      }
    }
    case 'token-bucket': {
      const tokens = Math.min(LIMIT, state.tokens + (now - state.last) * RATE_PER_MS)
      return { ...state, tokens, last: now }
    }
    case 'leaky-bucket': {
      const level = Math.max(0, state.level - (now - state.last) * RATE_PER_MS)
      return { ...state, level, last: now }
    }
    case 'gcra':
      return state
  }
}

/** Attempts to consume capacity for one request at `now`. Expects a rolled state. */
export function consume(state: LimiterState, now: number): { state: LimiterState; allowed: boolean } {
  switch (state.kind) {
    case 'fixed-window':
      if (state.count < LIMIT) return { state: { ...state, count: state.count + 1 }, allowed: true }
      return { state, allowed: false }
    case 'sliding-log':
      if (state.timestamps.length < LIMIT) {
        return { state: { ...state, timestamps: [...state.timestamps, now] }, allowed: true }
      }
      return { state, allowed: false }
    case 'sliding-counter': {
      const elapsed = now - state.currentStart
      const weight = (WINDOW_MS - elapsed) / WINDOW_MS
      const estimate = state.previous * weight + state.current
      if (estimate < LIMIT) return { state: { ...state, current: state.current + 1 }, allowed: true }
      return { state, allowed: false }
    }
    case 'token-bucket':
      if (state.tokens >= 1) return { state: { ...state, tokens: state.tokens - 1 }, allowed: true }
      return { state, allowed: false }
    case 'leaky-bucket':
      if (state.level + 1 <= LIMIT) return { state: { ...state, level: state.level + 1 }, allowed: true }
      return { state, allowed: false }
    case 'gcra': {
      const next = Math.max(now, state.tat) + EMISSION_MS
      if (next - now <= TOLERANCE_MS) return { state: { kind: 'gcra', tat: next }, allowed: true }
      return { state, allowed: false }
    }
  }
}
