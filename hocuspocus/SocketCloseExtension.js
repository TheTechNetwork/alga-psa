/**
 * Closes a WebSocket once the server has closed the last room on it.
 *
 * Since Hocuspocus 3, closing a room connection leaves its socket open and only
 * tells the client that the room is gone. Every browser client here uses one
 * socket per room and reconnects (with a fresh credential) when that socket
 * drops, so a revoked, expired or failed room has to drop it. Otherwise the
 * client would keep showing a live connection while its edits go nowhere.
 */
export class SocketCloseExtension {
  constructor() {
    // Before every other extension, so no other `connected` hook can close the
    // room before the socket is tracked.
    this.priority = 1000
    this.roomsBySocket = new WeakMap()
  }

  async connected({ connection }) {
    const socket = connection.webSocket
    const rooms = this.roomsBySocket.get(socket) ?? new Set()
    this.roomsBySocket.set(socket, rooms)
    rooms.add(connection)

    const release = event => {
      rooms.delete(connection)
      if (rooms.size === 0) socket.close(event?.code, event?.reason)
    }

    // A queued message can fail its check before this hook runs.
    if (!connection.document.hasConnection(connection)) return release()
    connection.onClose((_document, event) => release(event))
  }
}
