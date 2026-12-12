import { useEffect, useState } from 'react';

type ReadState<T> =
  | { status: 'loading' }
  | { status: 'ready'; data: T }
  | { status: 'missing' }
  | { status: 'error'; message: string };

export function useAttendeeRead<T>(path: string, token: string) {
  const [state, setState] = useState<ReadState<T>>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setState({ status: 'loading' });
      try {
        const response = await fetch(path, {
          headers: { Authorization: `Bearer ${token}` },
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
          cache: 'no-store',
        });
        if (controller.signal.aborted) return;
        if (response.status === 404) {
          setState({ status: 'missing' });
          return;
        }
        if (response.status === 401) throw new Error('Your session is no longer valid. Sign out and sign in again.');
        if (!response.ok) throw new Error('This information could not be loaded. Try again shortly.');
        const data: T = await response.json();
        if (!controller.signal.aborted) setState({ status: 'ready', data });
      } catch (error) {
        if (!controller.signal.aborted) {
          const message = error instanceof Error && error.name === 'Error'
            ? error.message : 'This information could not be loaded. Try again shortly.';
          setState({ status: 'error', message });
        }
      }
    }
    void load();
    return () => controller.abort();
  }, [path, token, attempt]);

  return { state, retry: () => setAttempt((current) => current + 1) };
}
