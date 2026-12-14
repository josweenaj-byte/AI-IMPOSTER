const rawEnvUrl = process.env.REACT_APP_SERVER_URL || '';

function resolveServerUrl() {
  if (typeof window !== 'undefined') {
    try {
      const params = new URLSearchParams(window.location.search);
      const override = params.get('server');
      if (override && /^https?:\/\//i.test(override)) {
        const clean = override.replace(/\/+$/, '');
        localStorage.setItem('aiimposter_server_url', clean);
        return clean;
      }
      const stored = localStorage.getItem('aiimposter_server_url');
      if (stored && /^https?:\/\//i.test(stored)) {
        return stored.replace(/\/+$/, '');
      }
    } catch {
      // ignore storage errors
    }
    if (!rawEnvUrl && window.location.hostname.endsWith('.vercel.app')) {
      return 'https://ai-imposter-arena.onrender.com';
    }
  }
  return rawEnvUrl.replace(/\/+$/, '');
}

export const SERVER_URL = resolveServerUrl();

export function apiUrl(path) {
  if (!path) return path;
  if (/^https?:\/\//i.test(path)) return path;
  return SERVER_URL ? `${SERVER_URL}${path}` : path;
}

export function assetUrl(url) {
  if (!url) return url;
  if (/^(https?:|data:|blob:)/i.test(url)) return url;
  return SERVER_URL && url.startsWith('/') ? `${SERVER_URL}${url}` : url;
}
