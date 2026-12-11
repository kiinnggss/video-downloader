import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  X,
  Download,
  Loader2,
  Sparkles,
  Clipboard,
  Play,
  Link2,
  Film,
  Music,
  Zap,
  ChevronRight,
  Clock,
} from 'lucide-react';
import { apiClient } from '../api/client';
import { FormatPickerModal } from './FormatPickerModal';
import { MediaPlayerModal } from './MediaPlayerModal';
import {
  useSpotlight,
  useMagneticButton,
  useTiltGlare,
  useRevealOnScroll,
} from '../hooks/useStudioMotion';

const RECENT_URLS_KEY = 'crystal_recent_urls';

function loadRecentUrls() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(RECENT_URLS_KEY);
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed.slice(0, 4) : [];
  } catch {
    return [];
  }
}

function saveRecentUrl(urlStr, title) {
  if (typeof window === 'undefined' || !urlStr) return [];
  try {
    const existing = loadRecentUrls().filter((item) => item.url !== urlStr);
    const next = [{ url: urlStr, title: title || urlStr }, ...existing].slice(0, 4);
    localStorage.setItem(RECENT_URLS_KEY, JSON.stringify(next));
    return next;
  } catch {
    return [];
  }
}

export function InspectorView({
  sharedUrl = '',
  onConsumeSharedUrl,
  onDownloadStarted,
  onNavigate,
  onOpenCookieModal,
}) {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [inspectData, setInspectData] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [quickDownloading, setQuickDownloading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [pasteHint, setPasteHint] = useState('');
  const [recentFiles, setRecentFiles] = useState([]);
  const [recentUrls, setRecentUrls] = useState(() => loadRecentUrls());
  const [previewMedia, setPreviewMedia] = useState(null);
  const urlInputRef = useRef(null);

  const spotlight = useSpotlight();
  const magneticInspect = useMagneticButton(4);
  const magneticDownload = useMagneticButton(4);
  const tiltMedia = useTiltGlare(3.5);
  const recentReveal = useRevealOnScroll();

  const runInspect = useCallback(async (targetUrl) => {
    const trimmed = String(targetUrl || '').trim();
    if (!trimmed) return;
    setLoading(true);
    setErrorMsg('');
    setPasteHint('');
    setInspectData(null);
    try {
      const data = await apiClient.inspect(trimmed);
      setInspectData(data);
      setRecentUrls(saveRecentUrl(trimmed, data?.title));
    } catch (err) {
      setErrorMsg(err.message || 'Failed to detect video stream');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    apiClient
      .getFiles('all')
      .then((list) => {
        if (Array.isArray(list)) {
          setRecentFiles(list.slice(-5).reverse());
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (sharedUrl) {
      setUrl(sharedUrl);
      runInspect(sharedUrl);
      if (onConsumeSharedUrl) onConsumeSharedUrl();
    }
  }, [sharedUrl, runInspect, onConsumeSharedUrl]);

  const handleInspectSubmit = async (e) => {
    e?.preventDefault();
    await runInspect(url);
  };

  const handlePaste = async () => {
    setPasteHint('');
    try {
      if (navigator?.clipboard?.readText) {
        const text = await navigator.clipboard.readText();
        const trimmed = (text || '').trim();
        if (trimmed) {
          setUrl(trimmed);
          if (/^https?:\/\//i.test(trimmed)) {
            await runInspect(trimmed);
          }
          return;
        }
        setPasteHint('Clipboard is empty. Copy a video link first.');
        urlInputRef.current?.focus();
        return;
      }
      setPasteHint('Clipboard access is unavailable here. Paste manually into the box.');
      urlInputRef.current?.focus();
    } catch {
      setPasteHint('Clipboard permission was blocked. Paste manually with Ctrl+V or long-press.');
      urlInputRef.current?.focus();
    }
  };

  const handleConfirmDownload = async (options) => {
    try {
      await apiClient.startDownload(options);
      if (onDownloadStarted) {
        onDownloadStarted();
      }
    } catch (err) {
      setErrorMsg(err.message || 'Failed to start download');
    }
  };

  const handleQuickBestDownload = async () => {
    if (!inspectData || quickDownloading) return;
    setQuickDownloading(true);
    setErrorMsg('');
    try {
      const bestVideo = (inspectData.formats || []).find((f) => f.resolution !== 'Audio');
      await apiClient.startDownload({
        url: inspectData.url || url.trim(),
        format_id: bestVideo?.format_id || 'best',
        is_audio: false,
        in_vault: false,
      });
      if (onDownloadStarted) {
        onDownloadStarted();
      }
    } catch (err) {
      setErrorMsg(err.message || 'Failed to start quick download');
    } finally {
      setQuickDownloading(false);
    }
  };

  const hasUrl = Boolean(url.trim());

  return (
    <div className="relative flex flex-col gap-6 w-full max-w-2xl mx-auto px-4 sm:px-6 pt-4 pb-28">
      {/* Editorial Hero Header + Oversized Architectural Watermark */}
      <section className="relative pt-2 sm:pt-4 pb-1">
        <div
          aria-hidden="true"
          className="pointer-events-none select-none absolute -top-5 -left-2 font-display font-extrabold uppercase tracking-tight leading-none text-[84px] sm:text-[124px] opacity-[0.045] overflow-hidden whitespace-nowrap"
          style={{ color: 'var(--text-secondary)' }}
        >
          CRYSTAL
        </div>

        <div className="relative flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span
              className="text-[11px] font-mono uppercase tracking-[0.18em]"
              style={{ color: 'var(--canvas-text-muted)' }}
            >
              Direct Stream Capture
            </span>
            <span
              className="text-[11px] font-mono px-2.5 py-0.5 rounded-full"
              style={{
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-secondary)',
                border: '1px solid var(--border-color)',
              }}
            >
              MP4 · MP3 · HLS
            </span>
          </div>

          <h1
            className="text-4xl sm:text-5xl leading-[0.98] tracking-tight"
            style={{ color: 'var(--canvas-text)' }}
          >
            <span className="font-display font-extrabold uppercase tracking-wide">
              Capture{' '}
            </span>
            <span
              className="font-editorial font-semibold text-[1.06em]"
              style={{ color: 'var(--text-secondary)' }}
            >
              any stream
            </span>
          </h1>
          <p className="text-sm max-w-lg" style={{ color: 'var(--canvas-text-muted)' }}>
            Paste a link from YouTube, TikTok, Instagram, HLS, or direct media URLs to inspect formats and save clean files.
          </p>
        </div>
      </section>

      {/* Primary Command Card with Cursor-Spotlight */}
      <form
        onSubmit={handleInspectSubmit}
        onMouseMove={spotlight.onMouseMove}
        className="surface-hero spotlight-card p-4 sm:p-5 flex flex-col gap-3"
      >
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div
            className="flex items-center gap-2 p-1.5 pl-3 surface-input flex-1 transition-all"
            style={{ borderRadius: 'var(--radius-button)' }}
          >
            <Link2 size={16} style={{ color: 'var(--text-muted)' }} className="flex-shrink-0" />
            <input
              ref={urlInputRef}
              type="url"
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                if (pasteHint) setPasteHint('');
              }}
              placeholder="https://youtube.com/watch?v=..."
              className="w-full bg-transparent text-sm font-medium focus:outline-none py-1.5"
              style={{ color: 'var(--text-primary)' }}
            />
            {url ? (
              <button
                type="button"
                onClick={() => {
                  setUrl('');
                  setInspectData(null);
                  setErrorMsg('');
                  setPasteHint('');
                }}
                className="p-1.5 rounded-lg transition-colors flex-shrink-0"
                style={{ color: 'var(--text-muted)' }}
                aria-label="Clear URL input"
              >
                <X size={16} />
              </button>
            ) : (
              <button
                type="button"
                onClick={handlePaste}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg flex-shrink-0 spring-press"
                style={{
                  backgroundColor: 'var(--bg-surface-muted)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--border-color)',
                }}
                title="Paste link from clipboard and inspect"
              >
                <Clipboard size={13} style={{ color: 'var(--text-secondary)' }} />
                <span>Paste</span>
              </button>
            )}
          </div>

          <button
            type="submit"
            disabled={loading || !hasUrl}
            onMouseMove={magneticInspect.onMouseMove}
            onMouseLeave={magneticInspect.onMouseLeave}
            className="px-6 py-2.5 text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 spring-press theme-btn-primary flex-shrink-0"
          >
            {loading ? (
              <>
                <Loader2 size={14} className="animate-spin" />
                <span>Scanning</span>
              </>
            ) : (
              <>
                <Sparkles size={14} />
                <span>Inspect</span>
              </>
            )}
          </button>
        </div>

        {pasteHint && (
          <p className="text-xs font-medium" style={{ color: 'var(--text-on-hero-muted)' }}>
            {pasteHint}
          </p>
        )}
      </form>

      {/* Recent Inspected URLs */}
      {!inspectData && !loading && recentUrls.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar px-0.5">
          <span
            className="flex items-center gap-1 text-xs font-mono flex-shrink-0"
            style={{ color: 'var(--canvas-text-muted)' }}
          >
            <Clock size={12} />
            <span>Recent:</span>
          </span>
          {recentUrls.map((item) => (
            <button
              key={item.url}
              type="button"
              onClick={() => {
                setUrl(item.url);
                runInspect(item.url);
              }}
              className="px-2.5 py-1 rounded-full text-xs font-medium truncate max-w-[190px] spring-press"
              style={{
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-secondary)',
                border: '1px solid var(--border-color)',
              }}
              title={item.url}
            >
              {item.title}
            </button>
          ))}
        </div>
      )}

      {/* Error Message */}
      {errorMsg && (
        <div className="p-4 surface-error text-xs text-center flex flex-col items-center gap-2">
          <span className="font-semibold">{errorMsg}</span>
          {(errorMsg.toLowerCase().includes('sign in') ||
            errorMsg.toLowerCase().includes('age') ||
            errorMsg.toLowerCase().includes('restricted') ||
            errorMsg.toLowerCase().includes('private') ||
            errorMsg.toLowerCase().includes('bot') ||
            errorMsg.toLowerCase().includes('cookie') ||
            errorMsg.toLowerCase().includes('429') ||
            errorMsg.toLowerCase().includes('403')) && (
            <button
              type="button"
              onClick={onOpenCookieModal}
              className="text-xs underline font-bold"
              style={{ color: 'var(--error-text)' }}
            >
              Add session cookies in Settings
            </button>
          )}
        </div>
      )}

      {/* Skeleton Loading State */}
      {loading && (
        <div className="surface-card p-4 sm:p-5 flex flex-col gap-3 animate-fade-in">
          <div className="w-full aspect-video rounded-xl skeleton-shimmer" />
          <div className="flex items-center justify-between gap-2">
            <div className="h-4 w-24 rounded-lg skeleton-shimmer" />
            <div className="h-4 w-20 rounded-lg skeleton-shimmer" />
          </div>
          <div className="h-5 w-4/5 rounded-lg skeleton-shimmer" />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            <div className="h-10 rounded-xl skeleton-shimmer" />
            <div className="h-10 rounded-xl skeleton-shimmer" />
          </div>
        </div>
      )}

      {/* Inspected Media Result Card with 3D Tilt & Specular Glare */}
      {inspectData && !loading && (
        <div className="surface-card-active overflow-hidden flex flex-col gap-4 p-4 sm:p-5 animate-fade-in">
          <div
            onMouseMove={tiltMedia.onMouseMove}
            onMouseLeave={tiltMedia.onMouseLeave}
            className="tilt-card relative w-full aspect-video rounded-xl overflow-hidden bg-black"
            style={{ border: '1px solid var(--border-color)' }}
          >
            {inspectData.thumbnail ? (
              <img
                src={inspectData.thumbnail}
                alt={inspectData.title}
                decoding="async"
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-white/60">
                <Film size={32} />
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/15 pointer-events-none" />
            <div className="tilt-glare" aria-hidden="true" />

            <span className="absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded-full bg-black/80 backdrop-blur-md text-white text-xs font-mono font-bold">
              {Math.floor((inspectData.duration || 0) / 60)}:
              {String((inspectData.duration || 0) % 60).padStart(2, '0')}
            </span>
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <span
                className="text-xs font-mono px-2.5 py-0.5 rounded-md font-medium truncate"
                style={{
                  backgroundColor: 'var(--bg-surface-muted)',
                  color: 'var(--text-secondary)',
                }}
              >
                {inspectData.author || 'Direct Stream'}
              </span>
              <span className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
                {(inspectData.formats || []).length} formats
              </span>
            </div>
            <h2 className="font-display font-bold text-2xl tracking-wide line-clamp-2 leading-tight">
              {inspectData.title}
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleQuickBestDownload}
              disabled={quickDownloading}
              onMouseMove={magneticDownload.onMouseMove}
              onMouseLeave={magneticDownload.onMouseLeave}
              className="py-3 px-4 font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 spring-press theme-btn-primary"
            >
              {quickDownloading ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Zap size={14} strokeWidth={2.4} />
              )}
              <span>Download Best MP4</span>
            </button>

            <button
              type="button"
              onClick={() => setIsModalOpen(true)}
              className="py-3 px-4 text-xs font-semibold flex items-center justify-center gap-1.5 spring-press"
              style={{
                backgroundColor: 'var(--bg-surface-muted)',
                color: 'var(--text-primary)',
                borderRadius: 'var(--radius-button)',
                border: '1px solid var(--border-color)',
              }}
            >
              <Download size={14} />
              <span>Format & Vault Options</span>
            </button>
          </div>
        </div>
      )}

      {/* Recent Downloads Strip with One-Shot Scroll Reveal */}
      {!inspectData && !loading && recentFiles.length > 0 && (
        <section
          ref={recentReveal.ref}
          className={`flex flex-col gap-3 reveal-section ${
            recentReveal.visible ? 'reveal-visible' : ''
          }`}
        >
          <div className="flex items-center justify-between px-0.5 border-b pb-2" style={{ borderColor: 'var(--border-color)' }}>
            <h2
              className="font-display text-lg font-bold uppercase tracking-wider"
              style={{ color: 'var(--canvas-text)' }}
            >
              Recent Downloads
            </h2>
            <button
              type="button"
              onClick={() => onNavigate?.('files')}
              className="text-xs font-mono font-semibold flex items-center gap-0.5 spring-press"
              style={{ color: 'var(--canvas-text-muted)' }}
            >
              <span>See All</span>
              <ChevronRight size={14} />
            </button>
          </div>

          <div className="flex flex-col gap-2">
            {recentFiles.map((file) => (
              <div
                key={file.file_id}
                onClick={() => setPreviewMedia(file)}
                onMouseMove={spotlight.onMouseMove}
                className="surface-card spotlight-card p-3 flex items-center justify-between gap-3 cursor-pointer spring-press"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-14 h-10 rounded-lg bg-black overflow-hidden relative flex items-center justify-center flex-shrink-0">
                    {file.thumbnail ? (
                      <img
                        src={file.thumbnail}
                        alt={file.title}
                        decoding="async"
                        className="w-full h-full object-cover"
                      />
                    ) : file.category === 'music' ? (
                      <Music size={15} className="text-white" />
                    ) : (
                      <Film size={15} className="text-white" />
                    )}
                    <div className="absolute inset-0 bg-black/35 flex items-center justify-center">
                      <Play size={11} fill="white" className="text-white" />
                    </div>
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                      {file.title}
                    </p>
                    <p className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
                      {((file.filesize || 0) / (1024 * 1024)).toFixed(1)} MB
                    </p>
                  </div>
                </div>

                <a
                  href={`/api/files/${file.file_id}/download`}
                  download={file.filename}
                  onClick={(e) => e.stopPropagation()}
                  className="p-2 rounded-lg flex-shrink-0"
                  style={{
                    backgroundColor: 'var(--bg-surface-muted)',
                    color: 'var(--text-secondary)',
                    border: '1px solid var(--border-color)',
                  }}
                  title="Save to device"
                  aria-label="Save to device"
                >
                  <Download size={14} />
                </a>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Format Modal */}
      <FormatPickerModal
        inspectData={inspectData}
        isOpen={isModalOpen}
        defaultInVault={false}
        onClose={() => setIsModalOpen(false)}
        onConfirm={handleConfirmDownload}
      />

      {/* Inline Media Player */}
      <MediaPlayerModal
        media={previewMedia}
        isOpen={Boolean(previewMedia)}
        onClose={() => setPreviewMedia(null)}
      />
    </div>
  );
}

export default InspectorView;
