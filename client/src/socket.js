import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { SERVER_URL } from './config';

export const socket = io(SERVER_URL || undefined, {
  autoConnect: true,
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 800,
});

export function useServerCountdown(questionEndsAt, serverTime, timerExpired) {
  const [remainingMs, setRemainingMs] = useState(0);

  useEffect(() => {
    if (!questionEndsAt || timerExpired) {
      setRemainingMs(0);
      return;
    }
    const clockOffset = serverTime ? Date.now() - serverTime : 0;

    const tick = () => {
      const adjustedNow = Date.now() - clockOffset;
      const left = Math.max(0, questionEndsAt - adjustedNow);
      setRemainingMs(left);
    };

    tick();
    const id = setInterval(tick, 100);
    return () => clearInterval(id);
  }, [questionEndsAt, serverTime, timerExpired]);

  return {
    remainingMs,
    remainingSec: Math.ceil(remainingMs / 1000),
  };
}
