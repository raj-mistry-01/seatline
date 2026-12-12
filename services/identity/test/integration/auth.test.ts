import 'reflect-metadata';
import { createHash, generateKeyPairSync, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { Pool } from 'pg';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { AppModule } from '../../src/app.module';
import { IdentityDatabase } from '../../src/identity.database';
import { hashPassword } from '../../src/security/password-hash';

const email = `registration-${randomUUID()}@example.test`;
const duplicateEmail = `duplicate-${randomUUID()}@example.test`;
const invalidEmail = `invalid-${randomUUID()}`;
const shortPasswordEmail = `short-password-${randomUUID()}@example.test`;
const loginEmail = `login-${randomUUID()}@example.test`;
const accountEmail = `account-${randomUUID()}@example.test`;
const updatedEmail = `updated-${randomUUID()}@example.test`;
const password = 'a long test-only password';
const invitationAddresses: string[] = [];
const signingKeys = generateKeyPairSync('rsa', { modulusLength: 2048 });
let database: Pool | undefined;
let app: INestApplication | undefined;
let authUrl: string;
let loginUserId: string;

beforeAll(async () => {
  if (!process.env.IDENTITY_TEST_DATABASE_URL && existsSync('.env.test.local')) {
    loadEnvFile('.env.test.local');
  }

  const connectionString = process.env.IDENTITY_TEST_DATABASE_URL;
  if (!connectionString || new URL(connectionString).pathname !== '/identity_test') {
    throw new Error('Set IDENTITY_TEST_DATABASE_URL to the dedicated identity_test database.');
  }

  database = new Pool({ connectionString, connectionTimeoutMillis: 3000 });
  const schema = await database.query<{ users_table: string | null }>(
    "SELECT to_regclass('users') AS users_table",
  );
  expect(schema.rows[0].users_table).toBe('users');
  const loginUser = await database.query<{ id: string }>(
    "INSERT INTO users (email, password_hash, role) VALUES ($1, $2, 'admin') RETURNING id",
    [loginEmail, await hashPassword(password)],
  );
  loginUserId = loginUser.rows[0].id;
  const privateKey = signingKeys.privateKey.export({ format: 'der', type: 'pkcs8' });
  vi.stubEnv('IDENTITY_JWT_PRIVATE_KEY', privateKey.toString('base64'));

  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(IdentityDatabase)
    .useValue(database)
    .compile();
  app = module.createNestApplication();
  await app.listen(0, '127.0.0.1');
  authUrl = `${await app.getUrl()}/api/auth`;
});

afterAll(async () => {
  try {
    await app?.close();
    await database?.query('DELETE FROM users WHERE lower(email) = ANY($1::text[])', [
      [email, duplicateEmail, invalidEmail, shortPasswordEmail, loginEmail, accountEmail, updatedEmail, ...invitationAddresses],
    ]);
    if (invitationAddresses.length) {
      await database?.query('DELETE FROM admin_invitations WHERE lower(email) = ANY($1::text[])', [
        invitationAddresses,
      ]);
    }
  } finally {
    vi.unstubAllEnvs();
    await database?.end();
  }
});

function postAuth(path: 'register' | 'register/admin' | 'login', body: object): Promise<Response> {
  return fetch(`${authUrl}/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function register(body: object): Promise<Response> {
  return postAuth('register', body);
}

test('registers a new attendee and stores a password hash', async () => {
  const response = await register({ email, password, role: 'admin' });
  expect(response.status).toBe(201);
  const body = await response.json();
  expect(body).toEqual({ id: expect.any(String), email, role: 'attendee' });

  const result = await database!.query<{ role: string; password_hash: string }>(
    'SELECT role, password_hash FROM users WHERE id = $1',
    [body.id],
  );
  expect(result.rows[0].role).toBe('attendee');
  expect(result.rows[0].password_hash).toBeTruthy();
  expect(result.rows[0].password_hash).not.toBe(password);
});

test.each([
  { email: invalidEmail, password },
  { email: shortPasswordEmail, password: 'short' },
])('rejects invalid registration input without creating a user', async (input) => {
  const response = await register(input);
  expect(response.status).toBe(400);
  const result = await database!.query('SELECT id FROM users WHERE email = $1', [input.email]);
  expect(result.rows).toEqual([]);
});

test('allows only one concurrent registration per email, regardless of case', async () => {
  const responses = await Promise.all([
    register({ email: duplicateEmail, password }),
    register({ email: duplicateEmail.toUpperCase(), password }),
  ]);

  expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
  const result = await database!.query('SELECT id FROM users WHERE lower(email) = $1', [duplicateEmail]);
  expect(result.rows).toHaveLength(1);
});

test('signs in with correct credentials and issues a verifiable access token', async () => {
  const response = await postAuth('login', { email: loginEmail.toUpperCase(), password });

  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store');
  const body = await response.json();
  expect(body).toEqual({ accessToken: expect.any(String), tokenType: 'Bearer', expiresIn: 900 });

  const claims = new JwtService().verify(body.accessToken, {
    publicKey: signingKeys.publicKey.export({ format: 'pem', type: 'spki' }),
    algorithms: ['RS256'],
    issuer: 'seatline-identity',
    audience: 'seatline-api',
  });
  expect(claims).toMatchObject({ sub: loginUserId, role: 'admin' });
  expect(claims.exp - claims.iat).toBe(900);
});

test('returns the same unauthorized response for wrong passwords and unknown accounts', async () => {
  const [wrongPassword, unknownAccount] = await Promise.all([
    postAuth('login', { email: loginEmail, password: 'incorrect password' }),
    postAuth('login', { email: `unknown-${randomUUID()}@example.test`, password }),
  ]);

  expect(wrongPassword.status).toBe(401);
  expect(unknownAccount.status).toBe(401);
  expect(await wrongPassword.json()).toEqual(await unknownAccount.json());
});

test('limits account settings to the signed-in attendee and requires the current password', async () => {
  const request = (token?: string, changes?: object) => fetch(`${authUrl}/me`, {
    method: changes ? 'PATCH' : 'GET',
    headers: { ...(token && { Authorization: `Bearer ${token}` }), 'Content-Type': 'application/json' },
    body: changes ? JSON.stringify(changes) : undefined,
  });
  const created = await register({ email: accountEmail, password });
  expect(created.status).toBe(201);
  const { id } = await created.json();
  const { accessToken } = await (await postAuth('login', { email: accountEmail, password })).json();
  const admin = await (await postAuth('login', { email: loginEmail, password })).json();
  expect((await request()).status).toBe(401);
  expect((await request(admin.accessToken)).status).toBe(403);
  expect(await (await request(accessToken)).json()).toEqual({ id, email: accountEmail, role: 'attendee' });
  expect((await request(accessToken, { email: updatedEmail, currentPassword: 'wrong password' })).status).toBe(403);
  expect((await request(accessToken, { email: loginEmail.toUpperCase(), currentPassword: password })).status).toBe(409);
  expect((await request(accessToken, { newPassword: 'short', currentPassword: password })).status).toBe(400);

  const edit = await request(accessToken, { email: updatedEmail.toUpperCase(), currentPassword: password });
  expect(edit.status).toBe(200);
  expect(await edit.json()).toEqual({ id, email: updatedEmail, role: 'attendee' });
  const newPassword = 'a different test-only password';
  expect((await request(accessToken, { newPassword, currentPassword: password })).status).toBe(200);
  expect((await postAuth('login', { email: accountEmail, password })).status).toBe(401);
  expect((await postAuth('login', { email: updatedEmail, password })).status).toBe(401);
  expect((await postAuth('login', { email: updatedEmail, password: newPassword })).status).toBe(200);
}, 15000);

async function provisionInvitation(options: { expired?: boolean; failedAttempts?: number } = {}) {
  const email = `invited-${randomUUID()}@example.test`;
  const code = randomUUID();
  invitationAddresses.push(email);
  await database!.query(
    `INSERT INTO admin_invitations (email, code_hash, created_at, expires_at, failed_attempts)
     VALUES ($1, $2, CURRENT_TIMESTAMP - INTERVAL '1 hour',
             CURRENT_TIMESTAMP + make_interval(mins => $3), $4)`,
    [email, createHash('sha256').update(code).digest(), options.expired ? -1 : 15, options.failedAttempts ?? 0],
  );
  return { email, code, password };
}

test('creates exactly one admin when two requests redeem the same invitation', async () => {
  const invitation = await provisionInvitation();
  const responses = await Promise.all([
    postAuth('register/admin', invitation),
    postAuth('register/admin', { ...invitation, email: invitation.email.toUpperCase() }),
  ]);

  expect(responses.map(({ status }) => status).sort()).toEqual([201, 400]);
  const created = responses.find((response) => response.status === 201)!;
  expect(await created.json()).toEqual({ id: expect.any(String), email: invitation.email, role: 'admin' });
  const state = await database!.query(
    'SELECT users.role, admin_invitations.used_at IS NOT NULL AS used FROM users JOIN admin_invitations USING (email) WHERE email = $1',
    [invitation.email],
  );
  expect(state.rows).toEqual([{ role: 'admin', used: true }]);
});

test('rejects an expired invitation without creating an account', async () => {
  const invitation = await provisionInvitation({ expired: true });
  expect((await postAuth('register/admin', invitation)).status).toBe(400);
  const accounts = await database!.query('SELECT id FROM users WHERE email = $1', [invitation.email]);
  expect(accounts.rows).toEqual([]);
});

test('locks the invitation after the fifth wrong code', async () => {
  const invitation = await provisionInvitation({ failedAttempts: 4 });
  expect((await postAuth('register/admin', { ...invitation, code: randomUUID() })).status).toBe(400);
  expect((await postAuth('register/admin', invitation)).status).toBe(400);

  const state = await database!.query('SELECT failed_attempts, used_at FROM admin_invitations WHERE email = $1', [
    invitation.email,
  ]);
  expect(state.rows).toEqual([{ failed_attempts: 5, used_at: null }]);
});
