import React, { useState, useEffect } from 'react';
import { Film, Music, Shield, Check, X, Download, Lock } from 'lucide-react';
import { formatBytes } from '../utils/preferences';

export function FormatPickerModal({
  inspectData,
  isOpen,
  defaultInVault = false,
  defaultAudio = false,
  onClose,
  onConfirm,
}) {
  const [selectedFormat, setSelectedFormat] = useState(
    inspectData?.formats?.[0]?.format_id || 'best'
  );
  const [isAudio, setIsAudio] = useState(Boolean(defaultAudio));
  const [inVault, setInVault] = useState(Boolean(defaultInVault));
  const [tabFilter, setTabFilter] = useState(defaultAudio ? 'audio' : 'all');

  useEffect(() => {
    if (!isOpen || !inspectData?.formats?.length) return;
    if (defaultAudio) {
      const audioFmt = inspectData.formats.find((f) => f.resolution === 'Audio');
      if (audioFmt) {
        setSelectedFormat(audioFmt.format_id);
        setIsAudio(true);
        setTabFilter('audio');
        return;
      }
    }
    setSelectedFormat(inspectData.formats[0].format_id);
    setIsAudio(inspectData.formats[0].resolution === 'Audio');
    setTabFilter('all');
  }, [inspectData, isOpen, defaultAudio]);

  useEffect(() => {
    if (isOpen) {
      setInVault(Boolean(defaultInVault));
    }
  }, [isOpen, defaultInVault]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !inspectData) return null;

  const handleSubmit = () => {
    onConfirm({
      url: inspectData.url,
      format_id: selectedFormat,
      is_audio: isAudio,
      in_vault: inVault,
    });
    onClose();
  };

  const filteredFormats = (inspectData.formats || []).filter((fmt) => {
    if (tabFilter === 'video') return fmt.resolution !== 'Audio';
    if (tabFilter === 'audio') return fmt.resolution === 'Audio';
    return true;
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/55 backdrop-blur-md animate-fade-in"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="format-picker-title"
        className="w-full max-w-md surface-card rounded-t-[28px] sm:rounded-[24px] p-6 flex flex-col gap-4 max-h-[90vh] overflow-y-auto no-scrollbar"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="w-10 h-1 rounded-full mx-auto -mt-1 sm:hidden"
          style={{ backgroundColor: 'var(--border-strong)' }}
        />

        {/* Header */}
        <div
          className="flex items-center justify-between pb-2.5 border-b"
          style={{ borderColor: 'var(--border-color)' }}
        >
          <div className="min-w-0 pr-2">
            <h3
              id="format-picker-title"
              className="font-display font-extrabold text-base"
              style={{ color: 'var(--text-primary)' }}
            >
              Choose Quality & Destination
            </h3>
            <p className="text-xs truncate pt-0.5" style={{ color: 'var(--text-muted)' }}>
              {inspectData.title}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 rounded-xl flex items-center justify-center spring-press flex-shrink-0"
            style={{ backgroundColor: 'var(--bg-surface-muted)', color: 'var(--text-secondary)' }}
            aria-label="Close quality picker"
          >
            <X size={16} />
          </button>
        </div>

        {/* Media Filter Segmented Tabs */}
        <div
          className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl surface-muted"
          style={{ borderRadius: 'var(--radius-button)' }}
        >
          {[
            { id: 'all', label: 'All' },
            { id: 'video', label: 'Video MP4' },
            { id: 'audio', label: 'Audio MP3' },
          ].map((tab) => {
            const active = tabFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setTabFilter(tab.id)}
                className="py-2 rounded-xl text-xs font-bold transition-all spring-press"
                style={
                  active
                    ? { backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }
                    : { color: 'var(--text-secondary)' }
                }
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Formats list */}
        <div className="flex flex-col gap-2 max-h-56 overflow-y-auto pr-0.5 no-scrollbar">
          {filteredFormats.map((fmt) => {
            const isFmtAudio = fmt.resolution === 'Audio';
            const isSelected = selectedFormat === fmt.format_id;
            return (
              <button
                key={fmt.format_id}
                type="button"
                onClick={() => {
                  setSelectedFormat(fmt.format_id);
                  setIsAudio(isFmtAudio);
                }}
                className="flex items-center justify-between p-3 rounded-2xl transition-all spring-press text-left"
                style={{
                  backgroundColor: isSelected ? 'var(--accent-soft)' : 'var(--bg-surface-muted)',
                  border: isSelected ? '1.5px solid var(--accent)' : '1px solid var(--border-color)',
                  color: 'var(--text-primary)',
                }}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className="p-2 rounded-xl flex-shrink-0"
                    style={{
                      backgroundColor: isSelected ? 'var(--accent)' : 'var(--bg-surface)',
                      color: isSelected ? 'var(--text-on-accent)' : 'var(--text-muted)',
                    }}
                  >
                    {isFmtAudio ? <Music size={16} /> : <Film size={16} />}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="font-bold text-sm font-mono tabular-nums">{fmt.resolution}</p>
                      {fmt.filesize_approx ? (
                        <span
                          className="text-[11px] font-mono tabular-nums px-2 py-0.5 rounded-md font-bold"
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            color: 'var(--accent-text)',
                          }}
                        >
                          ~{formatBytes(fmt.filesize_approx)}
                        </span>
                      ) : null}
                    </div>
                    <p className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                      {fmt.note || 'Direct stream'}
                    </p>
                  </div>
                </div>
                {isSelected && (
                  <div
                    className="w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 ml-2"
                    style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
                  >
                    <Check size={14} strokeWidth={3} />
                  </div>
                )}
              </button>
            );
          })}
        </div>

        {/* Vault Destination Toggle (accessible switch button) */}
        <button
          type="button"
          role="switch"
          aria-checked={inVault}
          onClick={() => setInVault(!inVault)}
          className="flex items-center justify-between p-3.5 rounded-2xl cursor-pointer transition-all spring-press text-left w-full"
          style={{
            backgroundColor: inVault ? 'var(--accent-vault-soft)' : 'var(--bg-surface-muted)',
            border: inVault ? '1.5px solid var(--accent-vault)' : '1px solid var(--border-color)',
          }}
        >
          <div className="flex items-center gap-3">
            <div
              className="p-2.5 rounded-xl"
              style={{
                backgroundColor: inVault ? 'var(--accent-vault)' : 'var(--bg-surface)',
                color: inVault ? '#FFFFFF' : 'var(--text-muted)',
              }}
            >
              <Shield size={17} strokeWidth={2.5} />
            </div>
            <div>
              <p className="font-bold text-xs uppercase tracking-wider font-mono" style={{ color: 'var(--text-primary)' }}>
                Save in Private Vault
              </p>
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                PIN-locked storage, hidden from Library
              </p>
            </div>
          </div>

          <div
            className="w-11 h-6 rounded-full transition-colors relative flex items-center px-0.5 flex-shrink-0"
            style={{ backgroundColor: inVault ? 'var(--accent-vault)' : 'var(--border-strong)' }}
          >
            <div
              className={`w-5 h-5 rounded-full bg-white shadow-md transform transition-transform ${
                inVault ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </div>
        </button>

        {/* Download action button */}
        <button
          type="button"
          onClick={handleSubmit}
          className="w-full py-3.5 font-extrabold text-xs uppercase tracking-wider flex items-center justify-center gap-2 spring-press theme-btn-primary"
          style={
            inVault
              ? { backgroundColor: 'var(--accent-vault)', color: '#FFFFFF' }
              : undefined
          }
        >
          {inVault ? (
            <>
              <Lock size={15} strokeWidth={2.6} />
              <span>Queue to Private Vault</span>
            </>
          ) : (
            <>
              <Download size={15} strokeWidth={2.6} />
              <span>Add to Queue</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}

export default FormatPickerModal;
