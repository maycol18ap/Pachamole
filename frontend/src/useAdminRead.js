import { useEffect, useState } from 'react'

export function useAdminRead(load, onSessionEnd) {
  const [state, setState] = useState(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    load(signal).then(
      (data) => { if (!signal.aborted) setState({ load, attempt, data }) },
      (error) => {
        if (signal.aborted) return
        if (error.status === 401) onSessionEnd()
        else setState({ load, attempt, error: error.message })
      },
    )
    return () => controller.abort()
  }, [load, attempt, onSessionEnd])

  return {
    ...(state?.load === load && state.attempt === attempt ? state : null),
    retry: () => setAttempt((number) => number + 1),
  }
}
