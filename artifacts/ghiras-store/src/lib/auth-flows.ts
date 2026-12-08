import type {
  AuthError,
  Session,
  SupabaseClient,
  User,
} from '@supabase/supabase-js';

export type SupabaseAuthClient = Pick<
  SupabaseClient['auth'],
  'signUp' | 'signInWithPassword' | 'getSession' | 'setSession'
>;

export type AuthFlowResult =
  | { status: 'authenticated'; session: Session; user: User }
  | { status: 'no-session'; user: User | null }
  | { status: 'error'; error: AuthError };

async function persistAndVerifySession(
  auth: SupabaseAuthClient,
  returnedSession: Session,
): Promise<Session> {
  const { data: storedData, error: storedError } = await auth.getSession();
  if (storedError) throw storedError;

  let storedSession = storedData.session;
  if (storedSession?.user.id !== returnedSession.user.id) {
    const { error: setError } = await auth.setSession({
      access_token: returnedSession.access_token,
      refresh_token: returnedSession.refresh_token,
    });
    if (setError) throw setError;

    const { data: verifiedData, error: verifiedError } = await auth.getSession();
    if (verifiedError) throw verifiedError;
    storedSession = verifiedData.session;
  }

  if (!storedSession || storedSession.user.id !== returnedSession.user.id) {
    throw new Error('Supabase did not persist the authenticated session.');
  }

  return storedSession;
}

export async function registerWithSession(
  auth: SupabaseAuthClient,
  input: { fullName: string; email: string; password: string },
): Promise<AuthFlowResult> {
  const { data, error } = await auth.signUp({
    email: input.email,
    password: input.password,
    options: { data: { full_name: input.fullName } },
  });

  if (error) return { status: 'error', error };
  if (!data.session) return { status: 'no-session', user: data.user };

  const session = await persistAndVerifySession(auth, data.session);
  return {
    status: 'authenticated',
    session,
    user: data.user ?? session.user,
  };
}

export async function loginWithSession(
  auth: SupabaseAuthClient,
  input: { email: string; password: string },
): Promise<AuthFlowResult> {
  const { data, error } = await auth.signInWithPassword({
    email: input.email,
    password: input.password,
  });

  if (error) return { status: 'error', error };
  if (!data.session) return { status: 'no-session', user: data.user };

  const session = await persistAndVerifySession(auth, data.session);
  return {
    status: 'authenticated',
    session,
    user: data.user ?? session.user,
  };
}
