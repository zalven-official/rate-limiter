import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ALGORITHMS, EMISSION_MS, LIMIT, TOLERANCE_MS, WINDOW_MS, type AlgoId, type LimiterState } from '@/lib/limiters'
import type { LimiterRun } from '@/lib/simulation'
import { cn } from '@/lib/utils'
import { TrafficLane } from '@/components/TrafficLane'

interface Props {
  id: AlgoId
  run: LimiterRun
  now: number
}

const clamp = (n: number) => Math.max(0, Math.min(100, n))

const BORDER: Record<AlgoId, string> = {
  'fixed-window': 'border-t-amber-400',
  'sliding-log': 'border-t-emerald-400',
  'sliding-counter': 'border-t-violet-400',
  'token-bucket': 'border-t-cyan-400',
  'leaky-bucket': 'border-t-rose-400',
  'gcra': 'border-t-sky-400',
}

function Bar({ percent, className }: { percent: number; className?: string }) {
  return (
    <div className="h-3 w-full overflow-hidden rounded-full bg-muted">
      <div
        className={cn('h-full rounded-full transition-all duration-300 ease-out', className ?? 'bg-primary')}
        style={{ width: `${clamp(percent)}%` }}
      />
    </div>
  )
}

function FixedWindowVisual({ state, now }: { state: Extract<LimiterState, { kind: 'fixed-window' }>; now: number }) {
  const elapsed = now - state.windowStart
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-5 gap-2">
        {Array.from({ length: LIMIT }, (_, i) => (
          <div
            key={i}
            className={cn(
              'h-10 rounded-md border transition-colors duration-300',
              i < state.count ? 'border-emerald-400 bg-emerald-400' : 'border-dashed border-muted-foreground/40',
            )}
          />
        ))}
      </div>
      <Bar percent={(elapsed / WINDOW_MS) * 100} className="bg-amber-400" />
      <p className="text-xs text-muted-foreground">
        {state.count}/{LIMIT} used · window resets in {((WINDOW_MS - elapsed) / 1000).toFixed(1)}s
      </p>
    </div>
  )
}

function SlidingLogVisual({ state, now }: { state: Extract<LimiterState, { kind: 'sliding-log' }>; now: number }) {
  const windowStart = now - WINDOW_MS
  return (
    <div className="space-y-3">
      <div className="relative h-12 rounded-md border bg-muted/50">
        {state.timestamps.map((t, i) => (
          <div
            key={i}
            className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 animate-pop rounded-full bg-emerald-400"
            style={{ left: `${clamp(((t - windowStart) / WINDOW_MS) * 100)}%` }}
          />
        ))}
        <span className="absolute bottom-0.5 left-1 text-[10px] text-muted-foreground">-5s</span>
        <span className="absolute bottom-0.5 right-1 text-[10px] text-muted-foreground">now</span>
      </div>
      <p className="text-xs text-muted-foreground">
        {state.timestamps.length}/{LIMIT} logged in the last 5s
      </p>
    </div>
  )
}

function SlidingCounterVisual({
  state,
  now,
}: {
  state: Extract<LimiterState, { kind: 'sliding-counter' }>
  now: number
}) {
  const elapsed = now - state.currentStart
  const weight = (WINDOW_MS - elapsed) / WINDOW_MS
  const estimate = state.previous * weight + state.current
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 text-center text-sm">
        <div className="rounded-md border p-2">
          <div className="text-xs text-muted-foreground">Previous</div>
          <div className="text-lg font-semibold">{state.previous}</div>
        </div>
        <div className="rounded-md border p-2">
          <div className="text-xs text-muted-foreground">Current</div>
          <div className="text-lg font-semibold">{state.current}</div>
        </div>
      </div>
      <div className="relative">
        <Bar percent={(estimate / LIMIT) * 100} className="bg-violet-400" />
        <div className="absolute inset-y-0 right-0 w-px bg-foreground/60" title="limit" />
      </div>
      <p className="text-xs text-muted-foreground">
        Estimate {estimate.toFixed(1)} / {LIMIT} · previous weighted {(weight * 100).toFixed(0)}%
      </p>
    </div>
  )
}

function TokenBucketVisual({ state }: { state: Extract<LimiterState, { kind: 'token-bucket' }> }) {
  return (
    <div className="space-y-3">
      <div className="flex h-24 items-end gap-2 rounded-md border p-2">
        <div className="relative h-full flex-1 overflow-hidden rounded-md border-2 border-foreground/40 bg-muted/50">
          <div
            className="absolute inset-x-0 bottom-0 bg-cyan-400 transition-all duration-150 ease-linear"
            style={{ height: `${clamp((state.tokens / LIMIT) * 100)}%` }}
          />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        {state.tokens.toFixed(1)} / {LIMIT} tokens · refills 1 every 1s
      </p>
    </div>
  )
}

function LeakyBucketVisual({ state }: { state: Extract<LimiterState, { kind: 'leaky-bucket' }> }) {
  return (
    <div className="space-y-3">
      <div className="flex h-24 items-end gap-2 rounded-md border p-2">
        <div className="relative h-full flex-1 overflow-hidden rounded-b-xl rounded-t-sm border-2 border-foreground/40 bg-muted/50">
          <div
            className="absolute inset-x-0 bottom-0 bg-rose-400 transition-all duration-150 ease-linear"
            style={{ height: `${clamp((state.level / LIMIT) * 100)}%` }}
          />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        Level {state.level.toFixed(1)} / {LIMIT} · drains 1 every 1s
      </p>
    </div>
  )
}


function GcraVisual({ state, now }: { state: Extract<LimiterState, { kind: 'gcra' }>; now: number }) {
  const ahead = Math.max(0, state.tat - now)
  const available = Math.max(0, Math.floor((TOLERANCE_MS - ahead) / EMISSION_MS))
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-5 gap-2">
        {Array.from({ length: LIMIT }, (_, i) => (
          <div
            key={i}
            className={cn(
              'h-10 rounded-md border transition-colors duration-300',
              i < LIMIT - available ? 'border-sky-400 bg-sky-400' : 'border-dashed border-muted-foreground/40',
            )}
          />
        ))}
      </div>
      <Bar percent={(ahead / TOLERANCE_MS) * 100} className="bg-sky-400" />
      <p className="text-xs text-muted-foreground">
        {available}/{LIMIT} requests available · TAT is {(ahead / 1000).toFixed(1)}s ahead of now
      </p>
    </div>
  )
}

function Visual({ run, now }: { run: LimiterRun; now: number }) {
  const s = run.state
  switch (s.kind) {
    case 'fixed-window':
      return <FixedWindowVisual state={s} now={now} />
    case 'sliding-log':
      return <SlidingLogVisual state={s} now={now} />
    case 'sliding-counter':
      return <SlidingCounterVisual state={s} now={now} />
    case 'token-bucket':
      return <TokenBucketVisual state={s} />
    case 'leaky-bucket':
      return <LeakyBucketVisual state={s} />
    case 'gcra':
      return <GcraVisual state={s} now={now} />
  }
}

export function LimiterCard({ id, run, now }: Props) {
  const info = ALGORITHMS.find((a) => a.id === id)!
  const last = run.decisions.at(-1)
  return (
    <Card className={cn('border-t-2 bg-card/70 backdrop-blur-sm transition-shadow duration-300', BORDER[id], last && !last.allowed && 'ring-2 ring-red-400/60')}>
      <CardHeader>
        <div className="flex items-start justify-between gap-2">
          <CardTitle className="text-base">{info.name}</CardTitle>
          <div className="flex gap-1">
            <Badge variant="secondary">✓ {run.allowed}</Badge>
            <Badge variant="destructive">✕ {run.denied}</Badge>
          </div>
        </div>
        <CardDescription>{info.summary}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <Visual run={run} now={now} />

        <TrafficLane decisions={run.decisions} now={now} />

        <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground">
          <p>
            <span className="font-medium text-foreground">Pros:</span> {info.pros}
          </p>
          <p>
            <span className="font-medium text-foreground">Cons:</span> {info.cons}
          </p>
        </div>
      </CardContent>
    </Card>
  )
}
