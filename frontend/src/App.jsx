import React, { useState, useEffect } from 'react';
import { Download, Palette, Smartphone, Settings, ArrowUp } from 'lucide-react';
import { ThemeProvider } from './theme/ThemeContext';
import { InspectorView } from './components/InspectorView';
import { DownloadsView } from './components/DownloadsView';
import { FilesView } from './components/FilesView';
import { VaultView } from './components/VaultView';
import { BottomNav } from './components/BottomNav';
import { MiniDownloadBanner } from './components/MiniDownloadBanner';
import { InstallAppModal } from './components/InstallAppModal';
import { ThemeSwitcherModal } from './components/ThemeSwitcherModal';
import { CookieSettingsModal } from './components/CookieSettingsModal';
import { useTelemetry } from './api/telemetry';
import { apiClient } from './api/client';
import { useScrollProgress } from './hooks/useStudioMotion';

function extractSharedUrlFromLocation() {
  if (typeof window === 'undefined' || !window.location.search) return '';
  try {
    const params = new URLSearchParams(window.location.search);
    const directUrl = params.get('url');
    const sharedText = params.get('text') || '';
    const candidate = directUrl || sharedText;
    const match = candidate.match(/https?:\/\/[^\s"'<>]+/i);
    return match ? match[0] : '';
  } catch {
    return '';
  }
}

function CrystalShell() {
  const [tab, setTab] = useState('home');
  const [installPromptEvent, setInstallPromptEvent] = useState(null);
  const [isInstallModalOpen, setIsInstallModalOpen] = useState(false);
  const [isThemeModalOpen, setIsThemeModalOpen] = useState(false);
  const [isCookieModalOpen, setIsCookieModalOpen] = useState(false);
  const [sharedUrl, setSharedUrl] = useState(() => extractSharedUrlFromLocation());
  const { activeTask, activeTasks, lastUpdate, connectionState } = useTelemetry();
  const { isScrolled, progress, showBackToTop } = useScrollProgress();

  const isDownloading = activeTasks.length > 0;
  const showMiniBanner = tab !== 'downloads' && isDownloading;

  useEffect(() => {
    if (sharedUrl && typeof window !== 'undefined' && window.history?.replaceState) {
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, [sharedUrl]);

  useEffect(() => {
    const handleBeforeInstallPrompt = (e) => {
      e.preventDefault();
      setInstallPromptEvent(e);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    return () => window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
  }, []);

  useEffect(() => {
    apiClient.pingKeepAlive();
    const interval = setInterval(() => {
      apiClient.pingKeepAlive();
    }, 25000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    let wakeLock = null;
    const acquireLock = async () => {
      if (isDownloading && typeof navigator !== 'undefined' && 'wakeLock' in navigator) {
        try {
          wakeLock = await navigator.wakeLock.request('screen');
        } catch {
          // May be rejected if tab is backgrounded
        }
      }
    };
    acquireLock();

    return () => {
      if (wakeLock) {
        wakeLock.release().catch(() => {});
        wakeLock = null;
      }
    };
  }, [isDownloading]);

  return (
    <div className="relative min-h-screen theme-canvas hero-light-shaft flex flex-col justify-between overflow-x-hidden">
      {/* Shrinking Frosted-Glass Sticky Header */}
      <header
        className={`sticky-header-bar w-full ${isScrolled ? 'is-compact py-2.5' : 'py-4'}`}
      >
        <div className="w-full max-w-4xl mx-auto px-4 sm:px-6 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setTab('home')}
            className="flex items-center gap-2.5 min-w-0 text-left spring-press"
            aria-label="Go to Home"
          >
            <div
              className="flex items-center justify-center w-9 h-9 rounded-xl flex-shrink-0"
              style={{
                backgroundColor: 'var(--bg-surface-elevated)',
                color: 'var(--text-secondary)',
                border: '1px solid var(--border-strong)',
              }}
            >
              <Download size={17} strokeWidth={2.4} />
            </div>
            <div className="min-w-0">
              <div className="flex items-baseline gap-2">
                <span
                  className="font-display text-xl font-extrabold uppercase tracking-wider leading-none"
                  style={{ color: 'var(--canvas-text)' }}
                >
                  Crystal
                </span>
                <span
                  className="text-[10px] font-mono uppercase tracking-widest hidden sm:inline"
                  style={{ color: 'var(--canvas-text-muted)' }}
                >
                  Media Engine
                </span>
              </div>
            </div>
          </button>

          <div className="flex items-center gap-1.5 flex-shrink-0">
            <button
              type="button"
              onClick={() => setIsThemeModalOpen(true)}
              className="flex items-center gap-1.5 px-2.5 py-2 surface-card text-xs font-semibold spring-press"
              style={{ borderRadius: 'var(--radius-button)' }}
              title="Appearance & Themes"
              aria-label="Open theme switcher"
            >
              <Palette size={14} style={{ color: 'var(--text-secondary)' }} />
              <span
                className="w-2 h-2 rounded-full"
                style={{ backgroundColor: 'var(--accent)' }}
              />
            </button>

            <button
              type="button"
              onClick={() => setIsInstallModalOpen(true)}
              className="p-2 surface-card spring-press"
              style={{ borderRadius: 'var(--radius-button)', color: 'var(--text-secondary)' }}
              title="Install web app"
              aria-label="Install app"
            >
              <Smartphone size={14} />
            </button>

            <button
              type="button"
              onClick={() => setIsCookieModalOpen(true)}
              className="flex items-center gap-1.5 px-2.5 py-2 surface-card text-xs font-semibold spring-press"
              style={{ borderRadius: 'var(--radius-button)', color: 'var(--text-secondary)' }}
              title="Download settings & cookies"
              aria-label="Download settings and cookies"
            >
              <Settings size={14} />
              <span className="hidden sm:inline">Settings</span>
            </button>
          </div>
        </div>

        {/* Hairline scroll-progress bar */}
        <div
          className="absolute bottom-0 left-0 right-0 h-[1px] origin-left pointer-events-none"
          style={{
            backgroundColor: 'var(--accent)',
            transform: `scaleX(${progress})`,
            opacity: isScrolled ? 0.85 : 0,
            transition: 'opacity 0.2s ease',
          }}
          aria-hidden="true"
        />
      </header>

      <main className="w-full flex-1 flex flex-col pb-24">
        {tab === 'home' && (
          <InspectorView
            sharedUrl={sharedUrl}
            onConsumeSharedUrl={() => setSharedUrl('')}
            onNavigate={setTab}
            onOpenCookieModal={() => setIsCookieModalOpen(true)}
          />
        )}
        {tab === 'downloads' && (
          <DownloadsView
            activeTasks={activeTasks}
            lastUpdate={lastUpdate}
            connectionState={connectionState}
            onGoToHome={() => setTab('home')}
            onGoToFiles={() => setTab('files')}
          />
        )}
        {tab === 'files' && (
          <FilesView
            activeTasks={activeTasks}
            lastUpdate={lastUpdate}
          />
        )}
        {tab === 'vault' && <VaultView />}
      </main>

      {/* Floating back-to-top button (shifts above mini banner when active) */}
      {showBackToTop && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          className={`fixed ${showMiniBanner ? 'bottom-40' : 'bottom-24'} right-4 sm:right-6 z-30 w-10 h-10 flex items-center justify-center surface-card spring-press animate-fade-in`}
          style={{ borderRadius: 'var(--radius-pill)', color: 'var(--text-secondary)' }}
          aria-label="Back to top"
          title="Back to top"
        >
          <ArrowUp size={16} />
        </button>
      )}

      {/* Floating mini download banner when on other screens */}
      {showMiniBanner && (
        <MiniDownloadBanner
          tasks={activeTasks}
          onOpenDownloads={() => setTab('downloads')}
        />
      )}

      {/* Floating Navigation Dock */}
      <BottomNav
        currentTab={tab}
        onChangeTab={setTab}
        activeDownloadCount={activeTasks.length}
      />

      {/* Modals */}
      <InstallAppModal
        isOpen={isInstallModalOpen}
        onClose={() => setIsInstallModalOpen(false)}
        installPromptEvent={installPromptEvent}
      />

      <ThemeSwitcherModal
        isOpen={isThemeModalOpen}
        onClose={() => setIsThemeModalOpen(false)}
      />

      <CookieSettingsModal
        isOpen={isCookieModalOpen}
        onClose={() => setIsCookieModalOpen(false)}
      />
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <CrystalShell />
    </ThemeProvider>
  );
}
