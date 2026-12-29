/**
 * createYjsProvider() gives every room its own socket. destroy() must close
 * it, and a room the server closes must take the socket down with it
 * (SocketCloseExtension), or the client would show a live connection while its
 * edits go nowhere. Driven over a real WebSocket against the installed server.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider';
import { createYjsProvider } from '@alga-psa/ui/editor';
import { startHocuspocusServer } from './startHocuspocusServer';

const ROOM = 'document:tenant-1:doc-1';
const settle = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const startServer = () => startHocuspocusServer({ async onAuthenticate() { return {}; } });

async function openSynced(url: string) {
  process.env.NEXT_PUBLIC_HOCUSPOCUS_URL = url;
  const connection = createYjsProvider(ROOM, { token: 'room-token' });
  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Timed out waiting for sync')), 3000);
    connection.provider.on('synced', () => { clearTimeout(timeout); resolve(); });
  });
  return connection;
}

describe('createYjsProvider teardown', () => {
  const previousUrl = process.env.NEXT_PUBLIC_HOCUSPOCUS_URL;
  afterEach(() => {
    vi.restoreAllMocks();
    if (previousUrl === undefined) delete process.env.NEXT_PUBLIC_HOCUSPOCUS_URL;
    else process.env.NEXT_PUBLIC_HOCUSPOCUS_URL = previousUrl;
  });

  it('destroy() closes the socket for good and stops its connection check', async () => {
    const { server, sockets, url } = await startServer();
    try {
      const connection = await openSynced(url);
      const socket = connection.provider.configuration.websocketProvider;
      const clearIntervalSpy = vi.spyOn(globalThis, 'clearInterval');
      expect(sockets.live).toBe(1);

      connection.destroy();
      await settle(500);

      expect(sockets.live).toBe(0);
      expect(sockets.opened).toBe(1);
      expect(socket.shouldConnect).toBe(false);
      expect(clearIntervalSpy).toHaveBeenCalledWith(socket.intervals.connectionChecker);
    } finally {
      await server.destroy();
    }
  });

  it('drops the socket when the server closes its room, and the client reconnects', async () => {
    const { server, sockets, documents, url } = await startServer();
    const connection = await openSynced(url);
    try {
      const statuses: string[] = [];
      connection.provider.on('status', ({ status }: { status: string }) => statuses.push(status));
      const resynced = new Promise<void>((resolve) => connection.provider.on('synced', () => resolve()));

      documents.get(ROOM)!.getConnections()[0].close({ code: 4403, reason: 'Forbidden' });
      await resynced;

      expect(statuses).toContain('disconnected');
      expect(statuses.at(-1)).toBe('connected');
      expect(sockets).toEqual({ opened: 2, live: 1 });
      expect(documents.get(ROOM)!.getConnections()).toHaveLength(1);
    } finally {
      connection.destroy();
      await server.destroy();
    }
  });

  it('keeps a shared socket open until the server has closed its last room', async () => {
    const { server, sockets, documents, url } = await startServer();
    const socket = new HocuspocusProviderWebsocket({ url });
    const rooms = ['document:tenant-1:doc-a', 'document:tenant-1:doc-b'];
    const providers = rooms.map((name) => new HocuspocusProvider({ websocketProvider: socket, name, token: 'room-token' }));
    try {
      await Promise.all(providers.map((provider) => {
        const synced = new Promise<void>((resolve) => provider.on('synced', () => resolve()));
        provider.attach();
        return synced;
      }));
      expect(sockets).toEqual({ opened: 1, live: 1 });

      documents.get(rooms[0])!.getConnections()[0].close();
      await settle(200);
      expect(sockets).toEqual({ opened: 1, live: 1 });

      documents.get(rooms[1])!.getConnections()[0].close();
      await vi.waitFor(() => expect(sockets.opened).toBe(2), { timeout: 5000 });
    } finally {
      providers.forEach((provider) => provider.destroy());
      socket.destroy();
      await server.destroy();
    }
  });
});
