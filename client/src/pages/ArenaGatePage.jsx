import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { apiUrl } from '../config';
import { resolveRouteFromCode } from '../routes';

export default function ArenaGatePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [serverReady, setServerReady] = useState(null); // null = checking, true = online, false = waking

  // If QR scanned -> https://ai-imposter-tau.vercel.app/?code=8M4K2V (or T3N7Q5), route automatically via '/'
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const qrCode = params.get('code');
    if (qrCode) {
      const targetRoute = resolveRouteFromCode(qrCode);
      if (targetRoute) {
        navigate(targetRoute, { replace: true });
        return;
      }
      setCode(qrCode.toUpperCase());
      setError('Invalid QR arena code. Ask the host for the current event code.');
    }
  }, [location.search, navigate]);

  // Ping /api/health so Render wakes up early while students enter the code
  useEffect(() => {
    let active = true;
    let timer = null;

    const checkHealth = async () => {
      try {
        const res = await fetch(apiUrl('/api/health'));
        const data = await res.json().catch(() => null);
        if (active && res.ok && data?.ok) {
          setServerReady(true);
          return;
        }
      } catch {
        // ignore network wakeup error
      }
      if (active) {
        setServerReady(false);
        timer = setTimeout(checkHealth, 4000);
      }
    };

    checkHealth();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, []);

  const handleSubmit = (e) => {
    e.preventDefault();
    const targetRoute = resolveRouteFromCode(code);
    if (!targetRoute) {
      setError('Invalid event code. Scan the QR code on the Big Screen or ask the host.');
      return;
    }
    navigate(targetRoute);
  };

  return (
    <div className="min-h-screen w-full pixel-heart-bg flex items-center justify-center p-gutter-lg">
      <div className="w-full max-w-md flex flex-col items-center gap-gutter-md">
        <div className="round-float glass-pixel-badge rounded-sm px-gutter-lg py-gutter-xs flex items-center gap-2">
          <span className="font-pixel text-title-md pixel-title-glow">AI IMPOSTER</span>
          <span className="font-mono text-[11px] font-bold px-2 py-0.5 bg-[#0284c7] text-white border border-ink rounded-full">
            BEACHHACK&apos;27
          </span>
        </div>

        <div className="w-full p-gutter-xl bg-light-surface-bright border-2 border-ink rounded-lg arcade-shadow flex flex-col gap-gutter-md">
          <div className="text-center flex flex-col items-center gap-gutter-xs">
            <div className="w-12 h-12 rounded-md bg-blue-tint border-2 border-ink flex items-center justify-center text-light-primary">
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                qr_code_scanner
              </span>
            </div>
            <h1 className="font-pixel text-body-md text-light-on-surface mt-1">ARENA ACCESS GATE</h1>
            <p className="font-body text-body-md text-light-on-surface-variant">
              Scan the QR code on the Big Screen or enter your 6-character event access code below.
            </p>
            <div
              className={`mt-1 inline-flex items-center gap-1.5 px-gutter-sm py-0.5 rounded-full border border-ink font-mono text-[11px] ${
                serverReady === true
                  ? 'bg-pink-tint text-success'
                  : 'bg-blue-tint text-light-primary'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  serverReady === true ? 'bg-success' : 'bg-light-primary animate-pulse'
                }`}
              />
              <span>
                {serverReady === true
                  ? 'GAME SERVER ONLINE'
                  : serverReady === false
                  ? 'WAKING GAME SERVER...'
                  : 'CHECKING GAME SERVER...'}
              </span>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-sm">
            <label htmlFor="arena-code" className="flex flex-col gap-1">
              <span className="font-mono text-label-sm text-light-on-surface-variant uppercase">
                Event Access Code
              </span>
              <input
                id="arena-code"
                type="text"
                value={code}
                onChange={(e) => {
                  setCode(e.target.value.toUpperCase());
                  if (error) setError('');
                }}
                placeholder="ENTER 6-CHAR CODE"
                autoComplete="off"
                autoFocus
                maxLength={12}
                className="w-full px-gutter-md py-gutter-sm bg-light-surface-bright text-light-on-surface border-2 border-ink rounded-md arcade-shadow-sm text-center font-pixel text-title-md tracking-[0.25em] uppercase focus:outline-none focus:border-light-primary focus:ring-2 focus:ring-light-primary"
              />
            </label>

            {error && (
              <div className="px-gutter-md py-gutter-xs bg-light-error-container border-2 border-ink rounded-md font-mono text-label-sm text-light-on-error-container text-center">
                {error}
              </div>
            )}

            <button
              type="submit"
              className="w-full mt-1 px-gutter-lg py-gutter-sm bg-light-primary text-light-on-primary border-2 border-ink rounded-md arcade-shadow-sm font-body text-label-lg cursor-pointer transition-transform duration-state-change hover:-translate-y-0.5 active:translate-x-0.5 active:translate-y-0.5"
            >
              Enter Arena
            </button>
          </form>

          <p className="font-mono text-[11px] text-light-on-surface-variant text-center pt-gutter-xs border-t border-light-outline-variant">
            PROTECTED LOBBY &bull; ASK HOST OR SCAN QR TO JOIN
          </p>
        </div>
      </div>
    </div>
  );
}
