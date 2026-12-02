import { useEffect, useReducer, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Slider } from '@/components/ui/slider'
import { LimiterCard } from '@/components/LimiterCard'
import { ALGORITHMS, LIMIT, WINDOW_MS } from '@/lib/limiters'
import { createSim, simReducer, TICK_MS } from '@/lib/simulation'

function App() {
  const [sim, dispatch] = useReducer(simReducer, undefined, createSim)
  const [running, setRunning] = useState(false)
  const [rps, setRps] = useState(3)

  useEffect(() => {
    if (!running) return
    const id = setInterval(() => {
      // Convert requests/sec into a per-tick count, using probability for the fractional part.
      const expected = (rps * TICK_MS) / 1000
      const base = Math.floor(expected)
      const count = base + (Math.random() < expected - base ? 1 : 0)
      dispatch({ type: 'tick', count })
    }, TICK_MS)
    return () => clearInterval(id)
  }, [running, rps])

  return (
    <main className="mx-auto max-w-7xl space-y-6 p-6">
      <header className="space-y-1">
        <h1 className="text-3xl font-bold tracking-tight">Rate Limiting Algorithms</h1>
        <p className="text-muted-foreground">
          Every algorithm receives the same traffic. Limit: {LIMIT} requests per {WINDOW_MS / 1000}s.
        </p>
      </header>

      <Card>
        <CardContent className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setRunning((r) => !r)}>{running ? 'Pause' : 'Play'} traffic</Button>
            <Button variant="outline" onClick={() => dispatch({ type: 'request', count: 1 })}>
              Send 1 request
            </Button>
            <Button variant="outline" onClick={() => dispatch({ type: 'request', count: 10 })}>
              Burst ×10
            </Button>
            <Button variant="ghost" onClick={() => dispatch({ type: 'reset' })}>
              Reset
            </Button>
          </div>

          <div className="flex w-full items-center gap-4 md:w-80">
            <span className="whitespace-nowrap text-sm text-muted-foreground">{rps.toFixed(1)} req/s</span>
            <Slider
              value={[rps]}
              min={0.5}
              max={10}
              step={0.5}
              onValueChange={(v) => setRps(Array.isArray(v) ? v[0] : v)}
            />
          </div>
        </CardContent>
      </Card>

      <p className="font-mono text-sm text-muted-foreground">t = {(sim.now / 1000).toFixed(1)}s</p>

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {ALGORITHMS.map((a) => (
          <LimiterCard key={a.id} id={a.id} run={sim.runs[a.id]} now={sim.now} />
        ))}
      </section>
    </main>
  )
}

export default App
