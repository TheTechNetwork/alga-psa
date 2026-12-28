/** The installed Hocuspocus server on a free local port, wired like hocuspocus/server.js. */
export async function startHocuspocusServer(configuration: Record<string, unknown>) {
  const { Server } = await import('../../../../../hocuspocus/node_modules/@hocuspocus/server/dist/hocuspocus-server.esm.js');
  const { SocketCloseExtension } = await import('../../../../../hocuspocus/SocketCloseExtension.js');
  const { extensions = [], ...rest } = configuration as { extensions?: unknown[] };
  const server = new Server({
    port: 0,
    address: '127.0.0.1',
    quiet: true,
    stopOnSignals: false,
    ...rest,
    extensions: [new SocketCloseExtension(), ...extensions],
  } as ConstructorParameters<typeof Server>[0]);
  const sockets = { opened: 0, live: 0 };
  server.httpServer.on('upgrade', (_request, socket) => {
    sockets.opened += 1;
    sockets.live += 1;
    socket.on('close', () => { sockets.live -= 1; });
  });
  await server.listen();
  return {
    server,
    sockets,
    documents: server.hocuspocus.documents,
    url: `ws://127.0.0.1:${server.address.port}`,
  };
}
