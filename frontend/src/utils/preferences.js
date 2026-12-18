const PREFS_KEY = 'crystal_user_prefs_v1';

export const DEFAULT_PREFS = {
  defaultMode: 'video', // 'video' | 'audio'
  alwaysVault: false,
  autoSaveToDevice: false,
};

export function loadPreferences() {
  if (typeof window === 'undefined') return { ...DEFAULT_PREFS };
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw);
    return {
      defaultMode: parsed?.defaultMode === 'audio' ? 'audio' : 'video',
      alwaysVault: Boolean(parsed?.alwaysVault),
      autoSaveToDevice: Boolean(parsed?.autoSaveToDevice),
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function savePreferences(nextPrefs) {
  const merged = {
    ...DEFAULT_PREFS,
    ...nextPrefs,
  };
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(merged));
      window.dispatchEvent(new CustomEvent('crystal:prefs-changed', { detail: merged }));
    } catch {
      // Ignore storage quota failures
    }
  }
  return merged;
}

export function formatDuration(totalSeconds) {
  const secs = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatEta(seconds) {
  const secs = Math.max(0, Math.floor(Number(seconds) || 0));
  if (secs <= 0) return '';
  if (secs < 60) return `${secs}s`;
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  if (h > 0) return `${h}h ${m}m`;
  return s > 0 ? `${m}m ${s}s` : `${m}m`;
}

export function formatBytes(bytes) {
  const val = Number(bytes) || 0;
  if (val <= 0) return '0 MB';
  const gb = val / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(2)} GB`;
  const mb = val / (1024 * 1024);
  return `${mb.toFixed(mb >= 100 ? 0 : 1)} MB`;
}

export function extractUrlsFromText(text) {
  if (!text) return [];
  const matches = String(text).match(/https?:\/\/[^\s"'<>]+/gi) || [];
  const seen = new Set();
  const unique = [];
  for (const raw of matches) {
    const cleaned = raw.replace(/[),.;]+$/, '');
    if (cleaned && !seen.has(cleaned)) {
      seen.add(cleaned);
      unique.push(cleaned);
    }
  }
  return unique;
}
