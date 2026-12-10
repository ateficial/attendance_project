import { useEffect, useRef, useState } from 'react';

export function useRealtimePulse(onPulse, { enabled = true, interval = 30000 } = {}) {
  const callback = useRef(onPulse);
  const [lastPulse, setLastPulse] = useState(null);
  const [pulseCount, setPulseCount] = useState(0);
  const [connectionStatus, setConnectionStatus] = useState('waiting');
  callback.current = onPulse;

  useEffect(() => {
    if (!enabled) {
      setConnectionStatus('waiting');
      setLastPulse(null);
      return;
    }
    let stopped = false;
    let running = false;
    let timer;

    async function refresh() {
      if (stopped || running || document.hidden) return;
      window.clearTimeout(timer);
      running = true;
      try {
        const result = await callback.current();
        if (!stopped) {
          if (result === false) setConnectionStatus('offline');
          else {
            setLastPulse(new Date().toISOString());
            setPulseCount((value) => value + 1);
            setConnectionStatus('polling');
          }
        }
      } catch {
        if (!stopped) setConnectionStatus('offline');
      } finally {
        running = false;
        if (!stopped) timer = window.setTimeout(refresh, interval);
      }
    }

    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('online', refresh);
    timer = window.setTimeout(refresh, interval);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('online', refresh);
    };
  }, [enabled, interval]);

  return { isLive: false, isPolling: enabled && connectionStatus !== 'offline', lastPulse, pulseCount, connectionStatus };
}
