async function post(path: string, body: Record<string, string>, token?: string): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(`/api/auth/${path}`, {
      method: token ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new Error('Seatline could not be reached. Please try again.');
  }

  if (response.status >= 500) {
    throw new Error('The account service is temporarily unavailable. Please try again.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(typeof data?.message === 'string' ? data.message : 'Something went wrong. Please try again.');
  }
  return data;
}

export const register = (email: string, password: string, code?: string) =>
  code === undefined ? post('register', { email, password }) : post('register/admin', { email, password, code });

export const requestInvitation = (email: string) => post('admin-invitations', { email });

export async function updateAccount(token: string, changes: Record<string, string>) {
  const data = await post('me', changes, token);
  if (!data || typeof data !== 'object' || !('email' in data) || typeof data.email !== 'string') {
    throw new Error('Seatline could not confirm the update. Refresh My Account before retrying.');
  }
  return data.email;
}

export async function login(email: string, password: string) {
  const data = await post('login', { email, password });
  if (!data || typeof data !== 'object' || !('accessToken' in data) || typeof data.accessToken !== 'string') {
    throw new Error('Seatline could not start your session. Please try again.');
  }
  return data.accessToken;
}
