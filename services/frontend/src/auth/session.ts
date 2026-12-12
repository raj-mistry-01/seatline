type Session = { token: string; email: string; userId: string; role: 'attendee' | 'admin'; expiresAt: number };

const key = 'seatline.session';

// These claims guide the UI. The API verifies authorization independently.
export function createSession(token: string, email: string): Session {
  const encoded = token.split('.')[1];
  if (!encoded) throw new Error('Seatline could not start your session.');
  const { sub, role, exp } = JSON.parse(atob(encoded.replace(/-/g, '+').replace(/_/g, '/')));
  if (typeof sub !== 'string' || !sub || (role !== 'attendee' && role !== 'admin')
      || !Number.isFinite(exp) || exp * 1000 <= Date.now()) {
    throw new Error('Seatline could not start your session.');
  }
  return { token, email, userId: sub, role, expiresAt: exp * 1000 };
}

export function readSession() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) ?? 'null');
    if (saved && typeof saved.token === 'string' && typeof saved.email === 'string') {
      return createSession(saved.token, saved.email);
    }
  } catch {
    return null;
  }
  return null;
}

export function saveSession(session: Session | null) {
  try {
    if (session) sessionStorage.setItem(key, JSON.stringify(session));
    else sessionStorage.removeItem(key);
  } catch {
    // The current tab still works when browser storage is unavailable.
  }
}
