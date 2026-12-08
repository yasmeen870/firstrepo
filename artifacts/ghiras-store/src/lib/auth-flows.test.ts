import assert from 'node:assert/strict';
import test from 'node:test';
import type { AuthError, Session, User } from '@supabase/supabase-js';
import {
  loginWithSession,
  registerWithSession,
  type SupabaseAuthClient,
} from './auth-flows.ts';

function mockSession(userId = 'test-user'): Session {
  return {
    access_token: 'test-access-token',
    refresh_token: 'test-refresh-token',
    user: { id: userId },
  } as Session;
}

function mockUser(userId = 'test-user'): User {
  return { id: userId, identities: [{ identity_id: userId }] } as User;
}

function mockAuth(
  overrides: Partial<
    Pick<SupabaseAuthClient, 'signUp' | 'signInWithPassword'>
  > = {},
) {
  let storedSession: Session | null = null;
  let signUpCalls = 0;
  let signInCalls = 0;
  let setSessionCalls = 0;

  const auth = {
    signUp: async (input: Parameters<SupabaseAuthClient['signUp']>[0]) => {
      signUpCalls += 1;
      if (overrides.signUp) return overrides.signUp(input);
      return {
        data: { user: mockUser(), session: mockSession() },
        error: null,
      };
    },
    signInWithPassword: async (
      input: Parameters<SupabaseAuthClient['signInWithPassword']>[0],
    ) => {
      signInCalls += 1;
      if (overrides.signInWithPassword) {
        return overrides.signInWithPassword(input);
      }
      return {
        data: { user: mockUser(), session: mockSession() },
        error: null,
      };
    },
    getSession: async () => ({
      data: { session: storedSession },
      error: null,
    }),
    setSession: async () => {
      setSessionCalls += 1;
      storedSession = mockSession();
      return { data: { session: storedSession, user: storedSession.user }, error: null };
    },
  } as unknown as SupabaseAuthClient;

  return {
    auth,
    get calls() {
      return { signUpCalls, signInCalls, setSessionCalls };
    },
    setStoredSession(session: Session | null) {
      storedSession = session;
    },
  };
}

test('registration persists the returned session without attempting a login', async () => {
  const mock = mockAuth();
  const result = await registerWithSession(mock.auth, {
    fullName: 'Test Customer',
    email: 'customer@example.test',
    password: 'test-password',
  });

  assert.equal(result.status, 'authenticated');
  if (result.status === 'authenticated') {
    assert.equal(result.session.user.id, 'test-user');
    assert.equal(result.user.id, 'test-user');
  }
  assert.deepEqual(mock.calls, { signUpCalls: 1, signInCalls: 0, setSessionCalls: 1 });
});

test('registration without a session immediately signs in and persists the session', async () => {
  const mock = mockAuth({
    signUp: async () => ({
      data: { user: mockUser(), session: null },
      error: null,
    }),
  });

  const result = await registerWithSession(mock.auth, {
    fullName: 'Test Customer',
    email: 'customer@example.test',
    password: 'test-password',
  });

  assert.equal(result.status, 'authenticated');
  assert.deepEqual(mock.calls, { signUpCalls: 1, signInCalls: 1, setSessionCalls: 1 });
});

test('registration recognizes an existing account without signing up again', async () => {
  const existingUser = { ...mockUser(), identities: [] } as User;
  const mock = mockAuth({
    signUp: async () => ({
      data: { user: existingUser, session: null },
      error: null,
    }),
  });

  const result = await registerWithSession(mock.auth, {
    fullName: 'Test Customer',
    email: 'customer@example.test',
    password: 'test-password',
  });

  assert.equal(result.status, 'already-registered');
  assert.deepEqual(mock.calls, { signUpCalls: 1, signInCalls: 0, setSessionCalls: 0 });
});

test('registration reports the unconfirmed-email auth error if immediate login is blocked', async () => {
  const authError = Object.assign(new Error('Email not confirmed'), {
    status: 400,
    name: 'AuthApiError',
  }) as AuthError;
  const mock = mockAuth({
    signUp: async () => ({
      data: { user: mockUser(), session: null },
      error: null,
    }),
    signInWithPassword: async () => ({
      data: { user: null, session: null },
      error: authError,
    }),
  });

  const result = await registerWithSession(mock.auth, {
    fullName: 'Test Customer',
    email: 'customer@example.test',
    password: 'test-password',
  });

  assert.equal(result.status, 'error');
  if (result.status === 'error') assert.equal(result.error, authError);
  assert.deepEqual(mock.calls, { signUpCalls: 1, signInCalls: 1, setSessionCalls: 0 });
});

test('registration returns Supabase errors without creating a session', async () => {
  const authError = Object.assign(new Error('User already registered'), {
    status: 422,
    name: 'AuthApiError',
  }) as AuthError;
  const mock = mockAuth({
    signUp: async () => ({
      data: { user: null, session: null },
      error: authError,
    }),
  });

  const result = await registerWithSession(mock.auth, {
    fullName: 'Test Customer',
    email: 'customer@example.test',
    password: 'test-password',
  });

  assert.equal(result.status, 'error');
  if (result.status === 'error') assert.equal(result.error, authError);
  assert.deepEqual(mock.calls, { signUpCalls: 1, signInCalls: 0, setSessionCalls: 0 });
});

test('login persists its own returned session without attempting registration', async () => {
  const mock = mockAuth();
  const result = await loginWithSession(mock.auth, {
    email: 'customer@example.test',
    password: 'test-password',
  });

  assert.equal(result.status, 'authenticated');
  if (result.status === 'authenticated') {
    assert.equal(result.session.user.id, 'test-user');
    assert.equal(result.user.id, 'test-user');
  }
  assert.deepEqual(mock.calls, { signUpCalls: 0, signInCalls: 1, setSessionCalls: 1 });
});

test('login returns Supabase errors without attempting registration', async () => {
  const authError = Object.assign(new Error('Invalid login credentials'), {
    status: 400,
    name: 'AuthApiError',
  }) as AuthError;
  const mock = mockAuth({
    signInWithPassword: async () => ({
      data: { user: null, session: null },
      error: authError,
    }),
  });

  const result = await loginWithSession(mock.auth, {
    email: 'customer@example.test',
    password: 'wrong-password',
  });

  assert.equal(result.status, 'error');
  if (result.status === 'error') assert.equal(result.error, authError);
  assert.deepEqual(mock.calls, { signUpCalls: 0, signInCalls: 1, setSessionCalls: 0 });
});
