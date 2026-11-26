export interface Throttled<A extends unknown[]> {
  (...args: A): void
  /** Run the pending trailing call now, if there is one. */
  flush(): void
}

/** Calls `fn` at most once per `wait` ms: immediately when idle, then with the latest arguments. */
export function throttle<A extends unknown[]>(fn: (...args: A) => void, wait: number): Throttled<A> {
  let last = -Infinity
  let timer: ReturnType<typeof setTimeout> | null = null
  let pending: A | null = null

  const invoke = (): void => {
    if (timer) clearTimeout(timer)
    timer = null
    if (!pending) return
    const args = pending
    pending = null
    last = Date.now()
    fn(...args)
  }

  const throttled = (...args: A): void => {
    pending = args
    const remaining = wait - (Date.now() - last)
    if (remaining <= 0) invoke()
    else if (!timer) timer = setTimeout(invoke, remaining)
  }
  throttled.flush = invoke
  return throttled
}
