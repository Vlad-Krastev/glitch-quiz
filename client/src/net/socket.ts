import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { ActionResult, ClientAction, JoinRequest, JoinResult, PublicView } from '@glitchquiz/shared';
import { isDefinitiveJoinError } from './rejoin.js';
import { clearSession, codeFromUrl, isTvView, loadSession, saveSession } from './session.js';

export type Status = 'connecting' | 'online' | 'offline';

declare global {
  interface Window {
    QUIZ_SOCKET_URL?: string;
  }
}

// Cloud: /config.js names the Cloud Run URL (WebSockets can't pass Firebase Hosting's 60 s limit).
// Local dev: same origin through the Vite proxy.
const SERVER_URL: string | undefined = window.QUIZ_SOCKET_URL || import.meta.env.VITE_SERVER_URL || undefined;

export function useGame() {
  const socket = useMemo<Socket>(() => io(SERVER_URL ?? '/', { transports: ['websocket', 'polling'] }), []);
  const [view, setView] = useState<PublicView | null>(null);
  const [status, setStatus] = useState<Status>('connecting');
  // The last successful join is replayed on every reconnect, so a dropped phone rejoins by itself.
  const lastJoin = useRef<JoinRequest | null>(null);

  const join = useCallback(
    async (req: JoinRequest): Promise<JoinResult> => {
      const result: JoinResult = await socket.timeout(8000).emitWithAck('join', req).catch(() => ({ ok: false, error: 'Няма връзка със сървъра' }));
      if (result.ok) {
        if (!req.tv) saveSession(result.code, result.token, req.name);
        lastJoin.current = req.tv ? { code: result.code, name: '', tv: true } : { code: result.code, name: req.name, token: result.token };
      }
      return result;
    },
    [socket],
  );

  const act = useCallback(
    (action: ClientAction): Promise<ActionResult> =>
      socket.timeout(8000).emitWithAck('action', action).catch(() => ({ ok: false, error: 'Няма връзка със сървъра' })),
    [socket],
  );

  useEffect(() => {
    const onConnect = () => {
      setStatus('online');
      const urlCode = codeFromUrl();
      if (!lastJoin.current && isTvView() && urlCode) lastJoin.current = { code: urlCode, name: '', tv: true };
      if (!lastJoin.current) {
        const session = loadSession();
        // Only auto-rejoin the saved room when the link doesn't point somewhere else.
        if (session && (!urlCode || urlCode === session.code)) lastJoin.current = { code: session.code, name: session.name, token: session.token };
      }
      if (!lastJoin.current) return;
      void join(lastJoin.current).then((result) => {
        if (result.ok) return;
        // Don't keep showing a stale game: go back to the join screen. Only forget the saved
        // session when the room is really gone, so a timeout still rejoins on the next reconnect.
        setView(null);
        if (isDefinitiveJoinError(result.error)) {
          lastJoin.current = null;
          clearSession();
        }
      });
    };
    socket.on('connect', onConnect);
    socket.on('disconnect', () => setStatus('offline'));
    socket.on('connect_error', () => setStatus('offline'));
    socket.on('state', setView);
    return () => {
      socket.removeAllListeners();
      socket.close();
    };
  }, [socket, join]);

  /** Leave for good: forget the room on this device and go back to the start screen. */
  const leave = useCallback(async () => {
    await act({ type: 'leave' });
    lastJoin.current = null;
    clearSession();
    setView(null);
    history.replaceState(null, '', location.pathname);
    // A fresh connection, so the server no longer counts this tab as that player.
    socket.disconnect().connect();
  }, [act, socket]);

  return { view, status, join, act, leave };
}

export type Game = ReturnType<typeof useGame>;
