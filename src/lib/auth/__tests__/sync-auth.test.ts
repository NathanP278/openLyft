import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  SYNC_SESSION_COOKIE,
  SYNC_SESSION_MAX_AGE_SECONDS,
  isSyncAuthConfigured,
  verifyPassphrase,
  createSessionCookie,
  verifySessionCookie,
  requireSyncAuth,
} from '@/lib/auth/sync-auth';
import {
  hasValidRequestOrigin,
  shouldUseSecureCookie,
} from '@/lib/auth/request-origin';
import {
  GET as sessionGet,
  POST as sessionPost,
  DELETE as sessionDelete,
} from '@/app/api/auth/sync-session/route';

describe('sync-auth HMAC-SHA256 sessions, CSRF origin checks & /api/auth/sync-session', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = { ...originalEnv, NODE_ENV: 'test' };
    delete process.env.SYNC_ACCESS_KEY;
    delete process.env.OPENLIFT_PUBLIC_ORIGIN;
    delete process.env.VERCEL;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('operates in single-user open mode when SYNC_ACCESS_KEY is unset', () => {
    expect(SYNC_SESSION_COOKIE).toBe('openlift_sync_session');
    expect(SYNC_SESSION_MAX_AGE_SECONDS).toBe(2_592_000);
    expect(isSyncAuthConfigured()).toBe(false);
    expect(requireSyncAuth(new Request('http://localhost:3000/api/db/sync'))).toBeNull();
  });

  it('creates and verifies HMAC-SHA256 session cookies and rejects tampered/expired tokens', () => {
    process.env.SYNC_ACCESS_KEY = 'iron-barbell-passphrase';
    expect(isSyncAuthConfigured()).toBe(true);
    expect(verifyPassphrase('iron-barbell-passphrase')).toBe(true);
    expect(verifyPassphrase('wrong-passphrase')).toBe(false);

    const token = createSessionCookie();
    expect(token.split('.')).toHaveLength(4);
    expect(token.startsWith('v1.')).toBe(true);
    expect(verifySessionCookie(token)).toBe(true);
    expect(verifySessionCookie(`${SYNC_SESSION_COOKIE}=${token}`)).toBe(true);

    // Tampered signature fails
    const parts = token.split('.');
    const tampered = `${parts[0]}.${parts[1]}.${parts[2]}.tampered_sig`;
    expect(verifySessionCookie(tampered)).toBe(false);

    // Expired token fails
    const expired = `v1.${Date.now() - 10_000}.${parts[2]}.${parts[3]}`;
    expect(verifySessionCookie(expired)).toBe(false);

    // Different secret fails
    process.env.SYNC_ACCESS_KEY = 'different-key';
    expect(verifySessionCookie(token)).toBe(false);
  });

  it('enforces cookie or bearer auth in requireSyncAuth', () => {
    process.env.SYNC_ACCESS_KEY = 'lift-secret-123';
    const token = createSessionCookie();

    const unauthRes = requireSyncAuth(new Request('http://localhost:3000/api/db/sync'));
    expect(unauthRes).not.toBeNull();
    expect(unauthRes?.status).toBe(401);
    expect(unauthRes?.headers.get('cache-control')).toContain('no-store');

    const cookieReq = new Request('http://localhost:3000/api/db/sync', {
      headers: { cookie: `${SYNC_SESSION_COOKIE}=${token}` },
    });
    expect(requireSyncAuth(cookieReq)).toBeNull();

    const bearerReq = new Request('http://localhost:3000/api/db/sync', {
      headers: { authorization: 'Bearer lift-secret-123' },
    });
    expect(requireSyncAuth(bearerReq)).toBeNull();
  });

  it('validates same-origin CSRF rules and OPENLIFT_PUBLIC_ORIGIN', () => {
    const sameOriginReq = new Request('http://localhost:3000/api/auth/sync-session', {
      method: 'POST',
      headers: { origin: 'http://localhost:3000', 'sec-fetch-site': 'same-origin' },
    });
    expect(hasValidRequestOrigin(sameOriginReq)).toBe(true);

    const crossSiteReq = new Request('http://localhost:3000/api/auth/sync-session', {
      method: 'POST',
      headers: { origin: 'http://localhost:3000', 'sec-fetch-site': 'cross-site' },
    });
    expect(hasValidRequestOrigin(crossSiteReq)).toBe(false);

    const wrongOriginReq = new Request('http://localhost:3000/api/auth/sync-session', {
      method: 'POST',
      headers: { origin: 'https://evil.example.com' },
    });
    expect(hasValidRequestOrigin(wrongOriginReq)).toBe(false);

    process.env.OPENLIFT_PUBLIC_ORIGIN = 'https://lift.example.com';
    expect(
      hasValidRequestOrigin(
        new Request('http://internal:3000/api/auth/sync-session', {
          method: 'POST',
          headers: { origin: 'https://lift.example.com' },
        })
      )
    ).toBe(true);
    expect(
      hasValidRequestOrigin(
        new Request('http://internal:3000/api/auth/sync-session', {
          method: 'POST',
          headers: { origin: 'http://internal:3000' },
        })
      )
    ).toBe(false);
    expect(shouldUseSecureCookie(new Request('http://internal:3000/api/auth/sync-session'))).toBe(
      true
    );

    // Invalid OPENLIFT_PUBLIC_ORIGIN (http instead of https) rejects requests
    process.env.OPENLIFT_PUBLIC_ORIGIN = 'http://not-https.example.com';
    expect(hasValidRequestOrigin(sameOriginReq)).toBe(false);

    // Plain HTTP LAN without public origin does not force Secure cookie
    delete process.env.OPENLIFT_PUBLIC_ORIGIN;
    expect(shouldUseSecureCookie(new Request('http://192.168.1.10:3000/api/auth/sync-session'))).toBe(
      false
    );
    expect(
      shouldUseSecureCookie(
        new Request('http://192.168.1.10:3000/api/auth/sync-session', {
          headers: { 'x-forwarded-proto': 'https' },
        })
      )
    ).toBe(true);
  });

  it('handles GET, POST login, and DELETE logout on /api/auth/sync-session', async () => {
    process.env.SYNC_ACCESS_KEY = 'my-strong-passphrase';

    const statusUnauth = await sessionGet(new Request('http://localhost:3000/api/auth/sync-session'));
    expect(statusUnauth.status).toBe(200);
    expect(await statusUnauth.json()).toEqual({ authRequired: true, authenticated: false });

    const badOrigin = await sessionPost(
      new Request('http://localhost:3000/api/auth/sync-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', origin: 'https://attacker.test' },
        body: JSON.stringify({ passphrase: 'my-strong-passphrase' }),
      })
    );
    expect(badOrigin.status).toBe(403);

    const wrongPass = await sessionPost(
      new Request('http://localhost:3000/api/auth/sync-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', origin: 'http://localhost:3000' },
        body: JSON.stringify({ passphrase: 'wrong' }),
      })
    );
    expect(wrongPass.status).toBe(401);

    const loginRes = await sessionPost(
      new Request('http://localhost:3000/api/auth/sync-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', origin: 'http://localhost:3000' },
        body: JSON.stringify({ passphrase: 'my-strong-passphrase' }),
      })
    );
    expect(loginRes.status).toBe(200);
    const setCookie = loginRes.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain(`${SYNC_SESSION_COOKIE}=v1.`);
    expect(setCookie.toLowerCase()).toContain('httponly');
    expect(setCookie.toLowerCase()).toContain('samesite=lax');

    // Use issued cookie on GET
    const cookiePair = setCookie.split(';')[0];
    const statusAuth = await sessionGet(
      new Request('http://localhost:3000/api/auth/sync-session', {
        headers: { cookie: cookiePair },
      })
    );
    expect(await statusAuth.json()).toEqual({ authRequired: true, authenticated: true });

    // DELETE clears cookie
    const logoutRes = await sessionDelete(
      new Request('http://localhost:3000/api/auth/sync-session', {
        method: 'DELETE',
        headers: { origin: 'http://localhost:3000' },
      })
    );
    expect(logoutRes.status).toBe(200);
    const clearCookie = logoutRes.headers.get('set-cookie') ?? '';
    expect(clearCookie).toContain(`${SYNC_SESSION_COOKIE}=;`);
    expect(clearCookie.toLowerCase()).toContain('max-age=0');
  });
});
