import * as Y from 'yjs';
import { HocuspocusProvider, type HocuspocusProviderWebsocketConfiguration } from '@hocuspocus/provider';

/**
 * Build the Hocuspocus WebSocket URL.
 *
 * Selection is driven by NODE_ENV, never by sniffing the browser hostname, so
 * a dev server reached over a LAN/tailnet address still targets the configured
 * local Hocuspocus instance instead of deriving a same-origin URL.
 *
 * Development: NEXT_PUBLIC_HOCUSPOCUS_URL, defaulting to ws://localhost:1234.
 * Production: NEXT_PUBLIC_HOCUSPOCUS_URL, otherwise the same-origin
 *   ws(s)://{host}/hocuspocus URL (assuming a reverse proxy at /hocuspocus).
 */
export function getHocuspocusUrl(): string {
  // Explicit env var (must be NEXT_PUBLIC_ to reach the client bundle).
  const envUrl = process.env.NEXT_PUBLIC_HOCUSPOCUS_URL;

  if (process.env.NODE_ENV !== 'production') {
    return envUrl || 'ws://localhost:1234';
  }

  if (envUrl) return envUrl;

  if (typeof window !== 'undefined') {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/hocuspocus`;
  }

  // Server-side production: use internal URL for container-to-container
  // communication (not prefixed with NEXT_PUBLIC_ so it stays server-only).
  const internalUrl = process.env.HOCUSPOCUS_INTERNAL_URL;
  if (internalUrl) return internalUrl;

  return 'ws://localhost:1234';
}

type HocuspocusConnectionOptions = Pick<
  Partial<HocuspocusProviderWebsocketConfiguration>,
  'delay' | 'initialDelay' | 'factor' | 'maxAttempts' | 'minDelay' | 'maxDelay' | 'jitter'
>;

type YjsProviderOptions = HocuspocusConnectionOptions & {
  /** Sent in the query string of the socket URL. */
  parameters?: Record<string, string>;
  token?: string | (() => string) | (() => Promise<string>) | null;
  connect?: boolean;
};

/** Adds query parameters to the socket URL, where the server's hooks read them. */
export function withSocketParameters(url: string, parameters: Record<string, string> = {}): string {
  const query = new URLSearchParams(parameters).toString();
  return query ? `${url.replace(/\/+$/, '')}?${query}` : url;
}

export const createYjsProvider = (roomName: string, options: YjsProviderOptions = {}) => {
  const { parameters, token, connect, ...connectionOptions } = options;
  const ydoc = new Y.Doc();
  // The provider creates and owns this socket, so connect(), disconnect() and
  // destroy() act on it. `autoConnect` reaches the socket but is missing from
  // the provider's own option types.
  const configuration: ConstructorParameters<typeof HocuspocusProvider>[0] & { autoConnect: boolean } = {
    ...connectionOptions,
    url: withSocketParameters(getHocuspocusUrl(), parameters),
    name: roomName,
    document: ydoc,
    token: token ?? null,
    autoConnect: connect ?? true,
  };
  const provider = new HocuspocusProvider(configuration);

  const destroy = () => {
    provider.destroy();
    ydoc.destroy();
  };

  return { ydoc, provider, destroy };
};
