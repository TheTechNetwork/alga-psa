/**
 * Regression guard for the 2026-11 appliance incident: the server declares a
 * top-level onAuthenticate hook (ticket-change rooms), which makes Hocuspocus
 * require an Auth protocol message from EVERY client on EVERY room. A client
 * that passes the token only as a URL parameter and never sends that message
 * is closed by the server's idle-connection timeout with code 4408 and
 * reconnects forever. This test drives the installed server and the
 * real provider over a real WebSocket to pin both halves of the contract.
 * Document rooms authenticate with their own signed room credential
 * (startDocumentRoomConnection) and are not exercised here.
 */
import { describe, expect, it } from 'vitest';
import jwt from 'jsonwebtoken';
import { withSocketParameters } from '@alga-psa/ui/editor/yjs-config';
import { startHocuspocusServer } from './startHocuspocusServer';

const SECRET = 'auth-required-protocol-test-secret';
const IDLE_TIMEOUT_MS = 500;

function signalToken(secret: string, tenantId: string, userId: string): string {
  const now = Math.floor(Date.now() / 1000);
  return jwt.sign(
    {
      scope: 'notification-signals',
      tenantId,
      userId,
      sessionId: '33333333-3333-4333-8333-333333333333',
      iat: now,
      exp: now + 300,
    },
    secret,
    { algorithm: 'HS256', audience: 'notification-signals' },
  );
}

async function startServer() {
  const { resolveDocumentAuthenticationContext, resolveDocumentConnectionContext } = await import('../../../../../hocuspocus/ticketChangeConnectionContext.js');
  return startHocuspocusServer({
    onAuthenticate: resolveDocumentAuthenticationContext,
    onConnect: resolveDocumentConnectionContext,
    timeout: IDLE_TIMEOUT_MS,
  });
}

function once(target: { on: (e: string, cb: (arg: any) => void) => void }, event: string, timeoutMs = 3000) {
  return new Promise<any>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(`Timed out waiting for ${event}`)), timeoutMs);
    target.on(event, (arg: any) => { clearTimeout(timeout); resolve(arg); });
  });
}

describe('auth-required protocol contract (production hook wiring)', () => {
  it('signal room: a provider with the token option authenticates; a socket that never sends Auth is closed with 4408', async () => {
    process.env.HOCUSPOCUS_JWT_SECRET = SECRET;
    const tenantId = '11111111-1111-4111-8111-111111111111';
    const userId = '22222222-2222-4222-8222-222222222222';
    const token = signalToken(SECRET, tenantId, userId);
    const { server, documents, url } = await startServer();
    const { HocuspocusProvider } = await import('@hocuspocus/provider');
    const room = `notification-signals:${tenantId}:${userId}`;
    const urlWithToken = withSocketParameters(url, { token });
    try {
      // The shape useInternalNotifications uses: token option AND URL parameter.
      const provider = new HocuspocusProvider({ url: urlWithToken, name: room, token });
      try {
        await once(provider, 'authenticated');
        expect(documents.get(room)?.connections.size).toBe(1);
      } finally { provider.destroy(); }

      // Token only in the URL: without an Auth message the server never opens
      // the room and closes the idle socket.
      const closed = await new Promise<CloseEvent>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Timed out waiting for close')), 3000);
        const socket = new WebSocket(urlWithToken);
        socket.addEventListener('close', (event) => { clearTimeout(timeout); resolve(event); });
      });
      expect(closed.code).toBe(4408);
    } finally {
      await server.destroy();
    }
  });
});
