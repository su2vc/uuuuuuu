import { useCallback, useEffect, useRef, useState } from 'react';

// Both manual and cached credentials must open a fresh, authenticated cloud
// workspace. Only a successful manual login starts a new remember window.
export function useManagementLogin(cache, open) {
  const [session, setSession] = useState(null);
  const [restoring, setRestoring] = useState(Boolean(cache));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);
  const task = useRef(null);

  const login = useCallback(async (password, controller, cachedId) => {
    const { signal } = controller;
    setPending(true);
    setError(null);
    try {
      const next = await open(password, signal);
      if (signal.aborted) return;
      if (!cachedId) await cache?.remember(password);
      if (!signal.aborted) setSession(next);
    } catch (reason) {
      if (signal.aborted) return;
      if (cachedId && [401, 403].includes(reason.status)) await cache.forget(cachedId);
      if (!signal.aborted) setError(reason);
    } finally {
      if (!signal.aborted) setPending(false);
    }
  }, [cache, open]);

  useEffect(() => {
    if (cache) {
      const controller = new AbortController();
      task.current = controller;
      cache.read().then(async saved => {
        if (controller.signal.aborted) return;
        if (saved) await login(saved.password, controller, saved.id);
      }).catch(reason => {
        if (!controller.signal.aborted) setError(reason);
      }).finally(() => {
        if (!controller.signal.aborted) setRestoring(false);
      });
    }
    return () => task.current?.abort();
  }, [cache, login]);

  function cancel() {
    task.current?.abort();
    setRestoring(false);
    setPending(false);
    setError(null);
  }

  function submit(event) {
    event.preventDefault();
    if (pending || restoring) return;
    const input = event.currentTarget.elements.password;
    const password = input?.value;
    if (cache && !password) return;
    if (input) input.value = '';
    task.current?.abort();
    task.current = new AbortController();
    void login(password, task.current);
  }

  return { session, pending, restoring, error, submit };
}
