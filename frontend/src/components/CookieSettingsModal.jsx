import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  ShieldCheck,
  Key,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Upload,
  Lock,
  Download,
  Film,
  Music,
} from 'lucide-react';
import { apiClient } from '../api/client';
import { loadPreferences, savePreferences } from '../utils/preferences';

function looksLikeNetscapeCookies(text) {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'));
  if (!lines.length) return false;
  return lines.some((l) => l.split('\t').length >= 6);
}

export function CookieSettingsModal({ isOpen, onClose }) {
  const [cookieContent, setCookieContent] = useState('');
  const [hasCookies, setHasCookies] = useState(false);
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [prefs, setPrefs] = useState(() => loadPreferences());
  const fileInputRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      loadStatus();
      setPrefs(loadPreferences());
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const updatePref = (patch) => {
    const next = savePreferences({ ...prefs, ...patch });
    setPrefs(next);
  };

  const loadStatus = async () => {
    try {
      const data = await apiClient.getCookieStatus();
      setHasCookies(Boolean(data.has_cookies));
      setStatusMsg('');
      setErrorMsg('');
    } catch {
      // Keep previous state on background failure
    }
  };

  const handleCookieFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setCookieContent(text);
      setErrorMsg('');
    } catch {
      setErrorMsg('Could not read the selected file.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSave = async () => {
    const trimmed = cookieContent.trim();
    if (!trimmed) {
      setErrorMsg('Paste your cookies or upload a cookies.txt file before saving.');
      return;
    }
    if (!looksLikeNetscapeCookies(trimmed)) {
      setErrorMsg(
        'That does not look like a Netscape cookies.txt file (expected tab-separated lines). Export using a "Get cookies.txt" extension and try again.'
      );
      return;
    }
    setLoading(true);
    setStatusMsg('');
    setErrorMsg('');
    try {
      await apiClient.saveCookies(trimmed);
      setHasCookies(true);
      setCookieContent('');
      setStatusMsg('Cookies saved for this device.');
      setTimeout(() => setStatusMsg(''), 4000);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to save cookies.');
    } finally {
      setLoading(false);
    }
  };

  const handleClear = async () => {
    setLoading(true);
    setStatusMsg('');
    setErrorMsg('');
    try {
      await apiClient.clearCookies();
      setHasCookies(false);
      setCookieContent('');
      setStatusMsg('Session cookies removed.');
      setTimeout(() => setStatusMsg(''), 4000);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to clear cookies.');
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-md animate-fade-in"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md surface-card p-6 flex flex-col gap-5 max-h-[90vh] overflow-y-auto no-scrollbar"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cookie-settings-title"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h2
              id="cookie-settings-title"
              className="font-display text-lg font-extrabold"
              style={{ color: 'var(--text-primary)' }}
            >
              Settings & Cookies
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Download defaults and optional login cookies
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 rounded-xl flex items-center justify-center transition-colors"
            style={{ backgroundColor: 'var(--bg-surface-muted)', color: 'var(--text-secondary)' }}
            aria-label="Close dialog"
          >
            <X size={18} />
          </button>
        </div>

        {/* Download Preferences Section */}
        <div className="flex flex-col gap-2.5">
          <h3 className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
            Download defaults
          </h3>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => updatePref({ defaultMode: 'video' })}
              className="py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 spring-press"
              style={
                prefs.defaultMode === 'video'
                  ? { backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }
                  : {
                      backgroundColor: 'var(--bg-surface-muted)',
                      color: 'var(--text-secondary)',
                      border: '1px solid var(--border-color)',
                    }
              }
            >
              <Film size={14} />
              <span>Video MP4</span>
            </button>
            <button
              type="button"
              onClick={() => updatePref({ defaultMode: 'audio' })}
              className="py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 spring-press"
              style={
                prefs.defaultMode === 'audio'
                  ? { backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }
                  : {
                      backgroundColor: 'var(--bg-surface-muted)',
                      color: 'var(--text-secondary)',
                      border: '1px solid var(--border-color)',
                    }
              }
            >
              <Music size={14} />
              <span>Audio MP3</span>
            </button>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={prefs.alwaysVault}
            onClick={() => updatePref({ alwaysVault: !prefs.alwaysVault })}
            className="flex items-center justify-between p-3 rounded-2xl text-left transition-all"
            style={{
              backgroundColor: prefs.alwaysVault ? 'var(--accent-vault-soft)' : 'var(--bg-surface-muted)',
              border: prefs.alwaysVault
                ? '1px solid var(--accent-vault)'
                : '1px solid var(--border-color)',
            }}
          >
            <div className="flex items-center gap-2.5 pr-2">
              <Lock size={15} style={{ color: prefs.alwaysVault ? 'var(--accent-vault-text)' : 'var(--text-muted)' }} />
              <div>
                <p className="text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
                  Always save to Private Vault
                </p>
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Also hides recent links on the Home screen
                </p>
              </div>
            </div>
            <div
              className="w-10 h-5 rounded-full relative flex items-center px-0.5 flex-shrink-0"
              style={{ backgroundColor: prefs.alwaysVault ? 'var(--accent-vault)' : 'var(--border-strong)' }}
            >
              <div
                className={`w-4 h-4 rounded-full bg-white transition-transform ${
                  prefs.alwaysVault ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </div>
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={prefs.autoSaveToDevice}
            onClick={() => updatePref({ autoSaveToDevice: !prefs.autoSaveToDevice })}
            className="flex items-center justify-between p-3 rounded-2xl text-left transition-all"
            style={{
              backgroundColor: 'var(--bg-surface-muted)',
              border: '1px solid var(--border-color)',
            }}
          >
            <div className="flex items-center gap-2.5 pr-2">
              <Download size={15} style={{ color: 'var(--text-muted)' }} />
              <div>
                <p className="text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
                  Auto-save finished files to device
                </p>
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Off by default for cleaner bulk downloads (export ZIP from Library)
                </p>
              </div>
            </div>
            <div
              className="w-10 h-5 rounded-full relative flex items-center px-0.5 flex-shrink-0"
              style={{ backgroundColor: prefs.autoSaveToDevice ? 'var(--accent)' : 'var(--border-strong)' }}
            >
              <div
                className={`w-4 h-4 rounded-full bg-white transition-transform ${
                  prefs.autoSaveToDevice ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </div>
          </button>
        </div>

        <hr style={{ borderColor: 'var(--border-color)' }} />

        {/* Cookies Section (preserved + improved with file upload & validation) */}
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Key size={15} style={{ color: 'var(--accent-vault-text)' }} />
              <h3 className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
                Session Cookies (Optional)
              </h3>
            </div>
            {hasCookies ? (
              <span className="flex items-center gap-1 text-xs font-bold" style={{ color: 'var(--accent-text)' }}>
                <CheckCircle2 size={13} /> Active
              </span>
            ) : (
              <span className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                None saved
              </span>
            )}
          </div>

          <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            Most public videos work automatically. Only add cookies if a site asks you to sign in or confirm your age. On desktop, export a <code className="font-mono">cookies.txt</code> file using a Netscape cookie exporter extension, then upload or paste it below.
          </p>

          <div className="flex items-center justify-between gap-2">
            <label htmlFor="cookie-input" className="text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
              cookies.txt content
            </label>
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,text/plain"
              onChange={handleCookieFileUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold spring-press"
              style={{
                backgroundColor: 'var(--bg-surface-muted)',
                color: 'var(--text-primary)',
                border: '1px solid var(--border-color)',
              }}
            >
              <Upload size={12} />
              <span>Upload .txt file</span>
            </button>
          </div>

          <textarea
            id="cookie-input"
            rows={4}
            value={cookieContent}
            onChange={(e) => {
              setCookieContent(e.target.value);
              if (errorMsg) setErrorMsg('');
            }}
            placeholder="# Netscape HTTP Cookie File&#10;.example.com&#9;TRUE&#9;/&#9;TRUE&#9;1790000000&#9;session&#9;..."
            className="w-full rounded-2xl surface-input p-3 text-xs font-mono focus:outline-none resize-none"
          />

          {statusMsg && (
            <div
              className="px-3 py-2 rounded-xl text-xs flex items-center gap-2 font-semibold"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
            >
              <CheckCircle2 size={14} className="flex-shrink-0" />
              <span>{statusMsg}</span>
            </div>
          )}

          {errorMsg && (
            <div className="px-3 py-2 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-500 text-xs flex items-start gap-2">
              <AlertCircle size={14} className="flex-shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleSave}
              disabled={loading || !cookieContent.trim()}
              className="flex-1 py-2.5 px-4 text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 spring-press theme-btn-primary"
            >
              {loading ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={14} />}
              <span>Save Cookies</span>
            </button>

            {hasCookies && (
              <button
                type="button"
                onClick={handleClear}
                disabled={loading}
                className="py-2.5 px-3.5 rounded-xl bg-rose-500/15 text-rose-500 border border-rose-500/30 text-xs font-bold flex items-center justify-center gap-1 spring-press"
                title="Remove stored cookies"
              >
                <Trash2 size={14} />
                <span>Clear</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default CookieSettingsModal;
