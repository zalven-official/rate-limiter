import type { Decision } from '@/lib/simulation'
import { cn } from '@/lib/utils'

const FLIGHT_MS = 900
const STAGGER_MS = 120

/** Animates each request as a box: accepted ones pass the gate, rejected ones drop at it. */
export function TrafficLane({ decisions, now }: { decisions: Decision[]; now: number }) {
  const visible: { decision: Decision; delay: number }[] = []
  let prevT = -1
  let index = 0
  for (const decision of decisions) {
    // Requests sent in the same tick are staggered so a burst reads as separate boxes.
    index = decision.t === prevT ? index + 1 : 0
    prevT = decision.t
    const delay = index * STAGGER_MS
    if (now - decision.t < FLIGHT_MS + delay) visible.push({ decision, delay })
  }

  return (
    <div>
      <div className="mb-1 flex justify-between text-xs font-medium text-muted-foreground">
        <span>Incoming</span>
        <span>Gate</span>
        <span>Served</span>
      </div>
      <div className="relative h-16 rounded-md border bg-muted/40">
        <div className="absolute inset-y-1 left-1/2 w-px bg-foreground/40" />
        {visible.map(({ decision, delay }) => (
          <span
            key={decision.seq}
            className={cn('absolute top-1/2 -mt-1.5 size-3 rounded-sm', decision.allowed ? 'bg-emerald-400' : 'bg-red-400')}
            style={{
              animation: `${decision.allowed ? 'flow-accept' : 'flow-reject'} ${FLIGHT_MS}ms ease-in ${delay}ms both`,
            }}
            title={`${(decision.t / 1000).toFixed(1)}s · ${decision.allowed ? 'allowed' : 'rejected'}`}
          />
        ))}
      </div>
    </div>
  )
}
