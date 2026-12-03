/* Finite, cancellable preparation after interaction settles. One generator step
 * per idle callback bounds each slice to one condition trial; no polling after completion.
 */
export function createIdlePreparation(host: Document, owner: () => object,
  prepare: () => Generator<void>, blocked: () => boolean, onComplete?: () => void) {
  const view = host.defaultView ?? window
  const events = new AbortController()
  const pointers = new Set<number>()
  let delay: ReturnType<typeof setTimeout> | undefined
  let fallback: ReturnType<typeof setTimeout> | undefined
  let idle: number | undefined
  let task: Generator<void> | undefined
  let completed: object | undefined
  let generation = 0, disposed = false

  function cancel() {
    generation++
    if (delay !== undefined) clearTimeout(delay)
    if (fallback !== undefined) clearTimeout(fallback)
    if (idle !== undefined) view.cancelIdleCallback(idle)
    delay = fallback = idle = undefined
    task?.return(undefined)
    task = undefined
  }
  const suspended = () => disposed || host.hidden || pointers.size > 0 || blocked()

  function schedule() {
    cancel()
    if (disposed || host.hidden || pointers.size || completed === owner()) return
    const version = generation
    delay = setTimeout(() => {
      if (version !== generation) return
      delay = undefined
      if (suspended()) return
      const current = owner()
      task = prepare()
      let slices = 0, spent = 0
      const finish = () => { completed = current; cancel() }
      const queue = () => {
        if (typeof view.requestIdleCallback === 'function' && typeof view.cancelIdleCallback === 'function') {
          idle = view.requestIdleCallback(run)
        } else fallback = setTimeout(() => run(), 16)
      }
      const run = (deadline?: IdleDeadline) => {
        if (version !== generation) return
        idle = fallback = undefined
        if (suspended()) { cancel(); return }
        if (current !== owner()) { schedule(); return }
        if (++slices > 640) { finish(); return }
        if (deadline && deadline.timeRemaining() < 2) { queue(); return }
        const start = performance.now()
        try {
          const step = task!.next()
          spent += performance.now() - start
          if (step.done || spent >= 64) {
            finish()
            if (step.done && current !== owner()) onComplete?.()
          }
          else queue()
        } catch { finish() /* Preparation is optional; editing remains usable. */ }
      }
      queue()
    }, 250)
  }

  const options = { signal: events.signal, capture: true }
  host.addEventListener('pointerdown', event => { pointers.add(event.pointerId); cancel() }, options)
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    host.addEventListener(type, event => { pointers.delete(event.pointerId); schedule() }, options)
  }
  for (const type of ['keydown', 'input', 'wheel', 'pointermove'] as const) host.addEventListener(type, schedule, options)
  host.addEventListener('visibilitychange', () => { pointers.clear(); schedule() }, options)
  view.addEventListener('blur', () => { pointers.clear(); cancel() }, { signal: events.signal })
  return { schedule, cancel, dispose() { disposed = true; events.abort(); cancel() } }
}
