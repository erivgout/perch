import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { AppState } from '@shared/types'
import { throttle } from './lib/throttle'
import { readableError } from './lib/wallpapers'

/** Main pushes the whole state; it is the only source of truth. */
export function useAppState(): { state: AppState | null; error: string | null } {
  const [state, setState] = useState<AppState | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    const off = window.perch.onStateChanged((next) => live && setState(next))
    window.perch.getState().then(
      // A push that raced ahead of the initial fetch is newer; keep it.
      (initial) => live && setState((prev) => prev ?? initial),
      (e: unknown) => live && setError(readableError(e))
    )
    return () => {
      live = false
      off()
    }
  }, [])
  return { state, error }
}

/** How long a local edit wins over pushed state, after the last throttled send. */
const SETTLE_MS = 600

/**
 * A value that updates locally at once and reaches main throttled. While edits are in flight
 * the local draft is shown, so echoes of older values from main do not make the control jump.
 */
export function useLiveValue<T>(value: T, commit: (v: T) => void, wait = 80): [T, (v: T) => void] {
  const [draft, setDraft] = useState<{ v: T } | null>(null)
  const commitRef = useRef(commit)
  useLayoutEffect(() => {
    commitRef.current = commit
  })
  const send = useMemo(() => throttle((v: T) => commitRef.current(v), wait), [wait])
  useEffect(() => () => send.flush(), [send])
  useEffect(() => {
    if (!draft) return
    const timer = setTimeout(() => setDraft(null), wait + SETTLE_MS)
    return () => clearTimeout(timer)
  }, [draft, wait])
  const set = useCallback(
    (v: T) => {
      setDraft({ v })
      send(v)
    },
    [send]
  )
  return [draft ? draft.v : value, set]
}

export interface Toast {
  id: number
  message: string
}

export const RunContext = createContext<(task: Promise<unknown>) => void>(() => {})

/** Fire an IPC call; a rejection becomes a toast instead of an unhandled error. */
export function useRun(): (task: Promise<unknown>) => void {
  return useContext(RunContext)
}

export function useToasts(): { toasts: Toast[]; notify: (message: string) => void; dismiss: (id: number) => void } {
  const [toasts, setToasts] = useState<Toast[]>([])
  const nextId = useRef(1)
  const dismiss = useCallback((id: number) => setToasts((list) => list.filter((t) => t.id !== id)), [])
  const notify = useCallback(
    (message: string) => {
      const id = nextId.current++
      setToasts((list) => [...list.slice(-2), { id, message }])
      setTimeout(() => dismiss(id), 6000)
    },
    [dismiss]
  )
  return { toasts, notify, dismiss }
}
