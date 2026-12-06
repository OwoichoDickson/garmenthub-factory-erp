import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Run an async loader and keep { data, loading, error, reload }.
 * Re-runs when `deps` change; ignores results from stale runs.
 */
export function useQuery(loader, deps = [], initial = null) {
  const [data, setData] = useState(initial)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const run = useRef(0)

  const reload = useCallback(async () => {
    const id = ++run.current
    setLoading(true)
    try {
      const result = await loader()
      if (id === run.current) { setData(result); setError(null) }
    } catch (e) {
      if (id === run.current) setError(e)
    } finally {
      if (id === run.current) setLoading(false)
    }
  }, deps) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { reload() }, [reload])
  return { data, loading, error, reload }
}
