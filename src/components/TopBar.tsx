import React from 'react';
import type { WorkspaceMode } from '../types/pdf';
import { PWAInstallButton } from './PWAInstallButton';

interface TopBarProps {
  activeMode: WorkspaceMode;
  onSelectMode: (mode: WorkspaceMode) => void;
  hasActiveDoc: boolean;
  onOpenFileRequest: () => void;
  onExportActiveDoc: () => void;
  isExporting?: boolean;
}

const NAV_ITEMS: Array<{ id: WorkspaceMode; label: string }> = [
  { id: 'editor', label: 'Edit & Sign' },
  { id: 'create', label: 'Create PDF' },
  { id: 'convert', label: 'Convert' },
  { id: 'organize', label: 'Organize' },
  { id: 'protect', label: 'Protect' },
];

export const TopBar: React.FC<TopBarProps> = ({
  activeMode,
  onSelectMode,
  hasActiveDoc,
  onOpenFileRequest,
  onExportActiveDoc,
  isExporting = false,
}) => {
  const showExportAction = activeMode === 'editor' && hasActiveDoc;

  return (
    <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
      {/* Zone 1: Single-element brand wordmark */}
      <button
        type="button"
        onClick={() => onSelectMode('editor')}
        className="font-display text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-red-600 cursor-pointer"
      >
        PDFPro
      </button>

      {/* Zone 2: Clean single-line navigation links */}
      <nav
        aria-label="Primary workspaces"
        className="flex items-center gap-5 sm:gap-7 overflow-x-auto no-scrollbar"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = activeMode === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectMode(item.id)}
              className={`relative py-4 text-sm font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 ${
                isActive
                  ? 'text-slate-900 font-semibold'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              {item.label}
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-0.5 bg-red-600"
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: App install & primary action button */}
      <div className="flex items-center gap-2 shrink-0">
        <PWAInstallButton />
        {showExportAction ? (
          <button
            type="button"
            disabled={isExporting}
            onClick={onExportActiveDoc}
            className="px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-red-600 hover:bg-red-700 active:bg-red-800 disabled:opacity-60 rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
          >
            {isExporting ? 'Exporting…' : 'Export PDF'}
          </button>
        ) : (
          <button
            type="button"
            onClick={onOpenFileRequest}
            className="px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 active:bg-slate-950 rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
          >
            Open PDF
          </button>
        )}
      </div>
    </header>
  );
};
