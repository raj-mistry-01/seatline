import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AuthForm, type AuthMode } from './auth/auth-form';
import { createSession, readSession, saveSession } from './auth/session';
import './styles.css';
import { AdminEvents } from './admin/admin-events';
import { EventCatalog } from './events/event-catalog';
import { EventDetail } from './events/event-detail';
import { attendeeLinks, attendeeRoute } from './attendee/attendee-routes';
import { MyBookings } from './attendee/my-bookings';
import { MyAccount } from './attendee/my-account';
import { AttendeeNotifications } from './attendee/notifications';
import './attendee/attendee.css';

function TicketMark() {
  return <svg width="21" height="21" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M3 6h18v4a2 2 0 0 0 0 4v4H3v-4a2 2 0 0 0 0-4V6Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    <path d="M15.5 7.5v9" stroke="currentColor" strokeWidth="1.5" strokeDasharray="2 1.5" />
  </svg>;
}

function App() {
  const [mode, setMode] = useState<AuthMode>('signin');
  const [session, setSession] = useState(readSession);
  const home = session?.role === 'admin' ? '/admin' : session ? '/events' : '/';
  const route = attendeeRoute(window.location.pathname);

  useEffect(() => {
    function syncRoute() {
      const { pathname, search } = window.location;
      const attendee = attendeeRoute(pathname);
      const target = home === '/events'
        ? (attendee.eventId ? `/events/${attendee.eventId}` : attendee.path)
        : home;
      if (pathname !== target) {
        window.history.replaceState(null, '', target === '/events' && pathname === '/events/' ? target + search : target);
      }
    }

    syncRoute();
    window.addEventListener('popstate', syncRoute);
    return () => window.removeEventListener('popstate', syncRoute);
  }, [home]);

  useEffect(() => {
    if (!session) return;
    const expire = () => {
      if (Date.now() >= session.expiresAt) {
        saveSession(null);
        setSession(null);
      }
    };
    const timer = window.setInterval(expire, 1000);
    window.addEventListener('focus', expire);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', expire);
    };
  }, [session]);

  return (
    <div className="shell">
      <header className={session?.role === 'attendee' ? 'masthead attendee-masthead' : 'masthead'}>
        <a className="brand" href={home}><span className="brand-mark"><TicketMark /></span>seatline<span className="brand-dot">.</span></a>
        {session?.role === 'attendee' && (
          <nav className="attendee-nav" aria-label="Attendee navigation">
            {attendeeLinks.map(({ path, label }) => (
              <a href={path} key={path} aria-current={route.path === path ? (route.eventId ? 'location' : 'page') : undefined}>{label}</a>
            ))}
          </nav>
        )}
        {session && <div className="masthead-account">
          {session.role === 'attendee' && <AttendeeNotifications key={session.userId} token={session.token} userId={session.userId} />}
          <span className="masthead-email">{session.email}</span>
          <button className="signout" onClick={() => { saveSession(null); setSession(null); }}>Sign out <span aria-hidden="true">↗</span></button>
        </div>}
      </header>
      {session?.role === 'admin' && <AdminEvents token={session.token} />}
      {session?.role === 'attendee' && (
        route.eventId ? <EventDetail key={route.eventId} id={route.eventId} token={session.token} userId={session.userId} />
          : route.path === '/my-bookings' ? <MyBookings token={session.token} />
            : route.path === '/account' ? <MyAccount token={session.token} onEmailChanged={(email) => {
              const current = readSession();
              if (current?.token !== session.token) return;
              const updated = { ...current, email };
              saveSession(updated);
              setSession(updated);
            }} />
              : <EventCatalog token={session.token} />
      )}
      {!session && <main className="layout">
        <section className="hero" aria-labelledby="hero-title">
          <div className="hero-copy">
            <h1 id="hero-title">Make it a<br />night <em>out.</em></h1>
            <p>Find live events worth making plans for.</p>
          </div>
        </section>
        <div className="account">
          <AuthForm mode={mode} onChangeMode={setMode} onLogin={(token, email) => {
            const active = createSession(token, email);
            saveSession(active);
            setSession(active);
          }} />
        </div>
      </main>}
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
