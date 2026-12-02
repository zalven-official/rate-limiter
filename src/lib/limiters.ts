export const LIMIT = 5
export const WINDOW_MS = 5000
// Refill rate expressed per millisecond so the token bucket allows LIMIT per WINDOW_MS.
const RATE_PER_MS = LIMIT / WINDOW_MS
// The leaky bucket serves one queued request per slot, so LIMIT requests drain per WINDOW_MS.
const SERVE_MS = WINDOW_MS / LIMIT

export type AlgoId =
  | 'fixed-window'
  | 'sliding-log'
  | 'sliding-counter'
  | 'token-bucket'
  | 'leaky-bucket'

export type LimiterState =
  | { kind: 'fixed-window'; windowStart: number; count: number }
  | { kind: 'sliding-log'; timestamps: number[] }
  | { kind: 'sliding-counter'; currentStart: number; current: number; previous: number }
  | { kind: 'token-bucket'; tokens: number; last: number }
  | { kind: 'leaky-bucket'; pending: number[]; nextSlot: number }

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
    summary: 'Accepted requests wait in a queue and are served at a constant rate. Requests are rejected when the queue is full.',
    pros: 'Smooths traffic into a constant output rate.',
    cons: 'Bursts wait in the queue, so latency can rise.',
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
      return { kind: 'leaky-bucket', pending: [], nextSlot: now }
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
    case 'leaky-bucket':
      return { ...state, pending: state.pending.filter((t) => t > now) }
  }
}

/** Attempts to consume capacity for one request at `now`. Expects a rolled state. */
export function consume(
  state: LimiterState,
  now: number,
): { state: LimiterState; allowed: boolean; servedAt?: number } {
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
    case 'leaky-bucket': {
      if (state.pending.length >= LIMIT) return { state, allowed: false }
      // Each queued request is served one slot after the previous one, never before `now`.
      const servedAt = Math.max(now, state.nextSlot)
      return {
        state: { ...state, pending: [...state.pending, servedAt], nextSlot: servedAt + SERVE_MS },
        allowed: true,
        servedAt,
      }
    }
  }
}
