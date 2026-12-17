import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Lock, X } from 'lucide-react';
import type { LoadedPdfDocument, SavedSignature, WorkspaceMode } from './types/pdf';
import { createSamplePdf, destroyPdfJsDocument, loadPdfJsDocument } from './utils/pdfEngine';
import { TopBar } from './components/TopBar';
import { EditorWorkspace } from './components/EditorWorkspace';
import { CreateWorkspace } from './components/CreateWorkspace';
import { ConvertWorkspace } from './components/ConvertWorkspace';
import { OrganizeWorkspace } from './components/OrganizeWorkspace';
import { ProtectWorkspace } from './components/ProtectWorkspace';
import { OfflineIndicator } from './components/PWAInstallButton';

const SAVED_SIGS_KEY = 'pdfpro_saved_signatures_v1';

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div className="min-h-screen bg-[#F6F7F9] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h1 className="font-display text-lg font-bold text-slate-900">
              Something went wrong in PDFPro
            </h1>
            <p className="text-sm text-slate-600 break-words">{this.state.error.message}</p>
            <button
              type="button"
              onClick={() => this.setState({ error: null })}
              className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
            >
              Reload Workspace
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [activeMode, setActiveMode] = useState<WorkspaceMode>('editor');
  const [activeDoc, setActiveDoc] = useState<LoadedPdfDocument | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  const [savedSignatures, setSavedSignatures] = useState<SavedSignature[]>(() => {
    try {
      const raw = localStorage.getItem(SAVED_SIGS_KEY);
      return raw ? (JSON.parse(raw) as SavedSignature[]) : [];
    } catch {
      return [];
    }
  });

  const [pendingLockedDoc, setPendingLockedDoc] = useState<{
    bytes: Uint8Array;
    name: string;
    error?: string;
  } | null>(null);
  const [unlockPwInput, setUnlockPwInput] = useState('');

  const exportHandlerRef = useRef<(() => Promise<void>) | null>(null);
  const globalFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(SAVED_SIGS_KEY, JSON.stringify(savedSignatures));
    } catch {
      // Ignore storage quota errors
    }
  }, [savedSignatures]);

  const loadBytesAsActiveDoc = useCallback(
    async (bytes: Uint8Array, name: string, password?: string) => {
      try {
        const proxy = await loadPdfJsDocument(bytes, password);
        const pageCount = proxy.numPages;
        destroyPdfJsDocument(proxy);

        setPendingLockedDoc(null);
        setUnlockPwInput('');
        setActiveDoc({
          id: `doc-${crypto.randomUUID().slice(0, 8)}`,
          name,
          bytes,
          pageCount,
          fileSize: bytes.byteLength,
          password,
        });
      } catch (err) {
        const errName = err && typeof err === 'object' && 'name' in err ? String(err.name) : '';
        if (errName === 'PasswordException') {
          setPendingLockedDoc({
            bytes,
            name,
            error: password ? 'Incorrect password. Please try again.' : undefined,
          });
        } else {
          throw err;
        }
      }
    },
    [],
  );

  const handleOpenPdfFile = useCallback(
    async (file: File) => {
      const bytes = new Uint8Array(await file.arrayBuffer());
      await loadBytesAsActiveDoc(bytes, file.name);
    },
    [loadBytesAsActiveDoc],
  );

  const handleLoadSamplePdf = useCallback(async () => {
    const bytes = await createSamplePdf();
    await loadBytesAsActiveDoc(bytes, 'Consulting_Services_Agreement.pdf');
  }, [loadBytesAsActiveDoc]);

  const handleOpenGeneratedInEditor = useCallback(
    async (bytes: Uint8Array, name: string) => {
      await loadBytesAsActiveDoc(bytes, name);
      setActiveMode('editor');
    },
    [loadBytesAsActiveDoc],
  );

  const handleCommitBytesToDoc = useCallback(
    async (bytes: Uint8Array, name?: string) => {
      await loadBytesAsActiveDoc(bytes, name || activeDoc?.name || 'document.pdf');
    },
    [loadBytesAsActiveDoc, activeDoc?.name],
  );

  const handleRegisterExportHandler = useCallback((fn: (() => Promise<void>) | null) => {
    exportHandlerRef.current = fn;
  }, []);

  const handleSaveSignature = useCallback((sig: SavedSignature) => {
    setSavedSignatures((prev) => [sig, ...prev].slice(0, 12));
  }, []);

  const handleDeleteSavedSignature = useCallback((id: string) => {
    setSavedSignatures((prev) => prev.filter((s) => s.id !== id));
  }, []);

  return (
    <AppErrorBoundary>
      <div className="min-h-screen flex flex-col bg-[#F6F7F9] text-slate-900">
        <input
          ref={globalFileInputRef}
          type="file"
          accept=".pdf,application/pdf"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) {
              handleOpenPdfFile(f);
              setActiveMode('editor');
            }
          }}
          className="hidden"
        />

        <TopBar
          activeMode={activeMode}
          onSelectMode={setActiveMode}
          hasActiveDoc={Boolean(activeDoc)}
          onOpenFileRequest={() => globalFileInputRef.current?.click()}
          onExportActiveDoc={() => {
            exportHandlerRef.current?.();
          }}
          isExporting={isExporting}
        />

        <div className="flex-1">
          {activeMode === 'editor' && (
            <EditorWorkspace
              activeDoc={activeDoc}
              onOpenPdfFile={handleOpenPdfFile}
              onLoadSamplePdf={handleLoadSamplePdf}
              onSwitchMode={setActiveMode}
              onCommitBytesToDoc={handleCommitBytesToDoc}
              savedSignatures={savedSignatures}
              onSaveSignature={handleSaveSignature}
              onDeleteSavedSignature={handleDeleteSavedSignature}
              registerExportHandler={handleRegisterExportHandler}
              onExportStateChange={setIsExporting}
            />
          )}

          {activeMode === 'create' && (
            <CreateWorkspace onOpenGeneratedInEditor={handleOpenGeneratedInEditor} />
          )}

          {activeMode === 'convert' && (
            <ConvertWorkspace
              activeDoc={activeDoc}
              onOpenPdfFile={handleOpenPdfFile}
              onOpenGeneratedInEditor={handleOpenGeneratedInEditor}
            />
          )}

          {activeMode === 'organize' && (
            <OrganizeWorkspace
              activeDoc={activeDoc}
              onOpenGeneratedInEditor={handleOpenGeneratedInEditor}
            />
          )}

          {activeMode === 'protect' && (
            <ProtectWorkspace
              activeDoc={activeDoc}
              onOpenPdfFile={handleOpenPdfFile}
              onLoadSamplePdf={handleLoadSamplePdf}
            />
          )}
        </div>

        {pendingLockedDoc && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4"
            role="dialog"
            aria-modal="true"
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                loadBytesAsActiveDoc(
                  pendingLockedDoc.bytes,
                  pendingLockedDoc.name,
                  unlockPwInput,
                );
              }}
              className="w-full max-w-sm bg-white border border-slate-200 rounded-xl shadow-xl p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Lock className="w-4 h-4 text-red-600" />
                  <span>Password Required</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPendingLockedDoc(null);
                    setUnlockPwInput('');
                  }}
                  className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-slate-600">
                <span className="font-semibold text-slate-800">{pendingLockedDoc.name}</span> is
                password-protected. Enter the password to open it.
              </p>
              <input
                type="password"
                autoFocus
                value={unlockPwInput}
                onChange={(e) => setUnlockPwInput(e.target.value)}
                placeholder="Document password"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-red-600"
              />
              {pendingLockedDoc.error && (
                <p className="text-xs font-medium text-red-600">{pendingLockedDoc.error}</p>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPendingLockedDoc(null);
                    setUnlockPwInput('');
                  }}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
                >
                  Unlock PDF
                </button>
              </div>
            </form>
          </div>
        )}

        <OfflineIndicator />
      </div>
    </AppErrorBoundary>
  );
}
