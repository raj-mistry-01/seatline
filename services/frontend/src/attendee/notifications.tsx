import { useEffect, useState } from 'react';
import { eventDate } from '../events/event-format';

type CancellationNotice = { id: string; eventName: string; cancelledAt: string };

function readSeen(key: string): Set<string> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return new Set(Array.isArray(saved) ? saved.filter((id): id is string => typeof id === 'string') : []);
  } catch {
    return new Set();
  }
}

export function AttendeeNotifications({ token, userId }: { token: string; userId: string }) {
  const storageKey = `seatline.notifications.seen.${userId}`;
  const [seen, setSeen] = useState(() => readSeen(storageKey));
  const [notices, setNotices] = useState<CancellationNotice[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const unread = notices.filter((notice) => !seen.has(notice.id)).length;

  useEffect(() => {
    const controller = new AbortController();
    let fetching = false;
    async function load() {
      if (fetching || controller.signal.aborted) return;
      fetching = true;
      try {
        const response = await fetch('/api/bookings/me/notifications', {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]),
        });
        if (!response.ok) throw new Error();
        const items: unknown = await response.json();
        if (!Array.isArray(items)) throw new Error();
        if (!controller.signal.aborted) {
          setNotices(items);
          setStatus('ready');
        }
      } catch {
        if (!controller.signal.aborted) setStatus('error');
      } finally {
        fetching = false;
      }
    }
    function refreshWhenVisible() {
      if (document.visibilityState === 'visible') void load();
    }
    function updateSeen(event: StorageEvent) {
      if (event.key === storageKey) setSeen(readSeen(storageKey));
    }
    void load();
    const interval = window.setInterval(refreshWhenVisible, 30000);
    window.addEventListener('focus', refreshWhenVisible);
    window.addEventListener('storage', updateSeen);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      controller.abort();
      window.clearInterval(interval);
      window.removeEventListener('focus', refreshWhenVisible);
      window.removeEventListener('storage', updateSeen);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [token, storageKey]);

  function markAsRead() {
    const ids = notices.map(({ id }) => id);
    setSeen(new Set(ids));
    try {
      localStorage.setItem(storageKey, JSON.stringify(ids));
    } catch {
      // Keep this tab's read state if browser storage is unavailable.
    }
  }

  return (
    <details className="attendee-notifications">
      <summary><span>Notifications</span>{unread > 0 && <span className="notice-count" aria-label={`${unread} unread`}>{unread}</span>}</summary>
      <section className="notification-panel" aria-label="Cancellation notifications">
        {unread > 0 && <button className="text-button" type="button" onClick={markAsRead}>Mark all as read</button>}
        {status === 'loading' && <p role="status">Loading notifications…</p>}
        {status === 'error' && <p role="status">Notifications could not be refreshed.</p>}
        {status === 'ready' && notices.length === 0 && <p>No cancellation notifications.</p>}
        {notices.length > 0 && (
          <ul role="list">
            {notices.map((notice) => (
              <li key={notice.id}>
                <strong>{notice.eventName}</strong>
                {!seen.has(notice.id) && <span className="notice-new">New</span>}
                <p>The organiser cancelled this event.</p>
                <time dateTime={notice.cancelledAt}>{eventDate.format(new Date(notice.cancelledAt))}</time>
              </li>
            ))}
          </ul>
        )}
        <a className="attendee-link" href="/my-bookings">Go to My Bookings →</a>
      </section>
    </details>
  );
}
