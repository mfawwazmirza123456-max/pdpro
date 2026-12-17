import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Circle,
  Copy,
  Download,
  Eraser,
  FilePlus2,
  FileText,
  Highlighter,
  ImagePlus,
  Lock,
  MousePointer2,
  Pen,
  PenTool,
  Plus,
  Redo2,
  RotateCw,
  Square,
  Stamp,
  Trash2,
  Type,
  Undo2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type * as pdfjsLib from 'pdfjs-dist';
import type {
  EditorPage,
  EditorTool,
  LoadedPdfDocument,
  PdfAnnotation,
  PdfFontChoice,
  SavedSignature,
  SavedStamp,
  ShapeKind,
  StampVariant,
  WorkspaceMode,
} from '../types/pdf';
import {
  destroyPdfJsDocument,
  downloadBytes,
  exportEditedPdf,
  formatBytes,
  inspectPdfPages,
  loadPdfJsDocument,
  renderPageToCanvas,
} from '../utils/pdfEngine';
import { PdfPageSurface } from './PdfPageSurface';
import { SignatureModal } from './SignatureModal';
import { STAMP_TEMPLATES, StampModal, StampPreviewBadge, type StampSpec } from './StampModal';

interface EditorWorkspaceProps {
  activeDoc: LoadedPdfDocument | null;
  onOpenPdfFile: (file: File) => void;
  onLoadSamplePdf: () => void;
  onSwitchMode: (mode: WorkspaceMode) => void;
  onCommitBytesToDoc: (bytes: Uint8Array, name?: string) => void;
  savedSignatures: SavedSignature[];
  onSaveSignature: (sig: SavedSignature) => void;
  onDeleteSavedSignature: (id: string) => void;
  registerExportHandler: (fn: (() => Promise<void>) | null) => void;
  onExportStateChange: (exporting: boolean) => void;
}

interface ThumbnailProps {
  pdfJsDoc: pdfjsLib.PDFDocumentProxy;
  page: EditorPage;
  index: number;
  totalPages: number;
  isActive: boolean;
  onSelect: () => void;
  onRotate: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

const PageThumbnail: React.FC<ThumbnailProps> = ({
  pdfJsDoc,
  page,
  index,
  totalPages,
  isActive,
  onSelect,
  onRotate,
  onMoveUp,
  onMoveDown,
  onDuplicate,
  onDelete,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const targetScale = 148 / Math.max(page.widthPt, page.heightPt);
    renderPageToCanvas(
      pdfJsDoc,
      page.sourcePageIndex,
      canvas,
      targetScale,
      page.rotation,
      page.widthPt,
      page.heightPt,
    ).catch((err) => {
      if (!cancelled) console.error('Thumbnail error:', err);
    });
    return () => {
      cancelled = true;
    };
  }, [pdfJsDoc, page.sourcePageIndex, page.rotation, page.widthPt, page.heightPt]);

  return (
    <div
      className={`group rounded-lg p-2 transition-colors border ${
        isActive
          ? 'bg-red-50/50 border-red-600'
          : 'bg-white border-slate-200 hover:border-slate-300'
      }`}
    >
      <button
        type="button"
        onClick={onSelect}
        className="w-full flex flex-col items-center cursor-pointer"
      >
        <div className="bg-white border border-slate-200 shadow-xs overflow-hidden max-w-full">
          <canvas ref={canvasRef} className="block max-w-full h-auto" />
        </div>
      </button>

      <div className="mt-2 flex items-center justify-between gap-1">
        <span className="text-[11px] font-mono font-medium text-slate-500 tabular-nums">
          {String(index + 1).padStart(2, '0')}
        </span>
        <div className="flex items-center gap-0.5 opacity-80 group-hover:opacity-100">
          <button
            type="button"
            onClick={onRotate}
            title="Rotate 90°"
            className="p-1 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100 cursor-pointer"
          >
            <RotateCw className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={onMoveUp}
            disabled={index === 0}
            title="Move page up"
            className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30 rounded hover:bg-slate-100 cursor-pointer"
          >
            <ArrowUp className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={onMoveDown}
            disabled={index === totalPages - 1}
            title="Move page down"
            className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30 rounded hover:bg-slate-100 cursor-pointer"
          >
            <ArrowDown className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={onDuplicate}
            title="Duplicate page"
            className="p-1 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100 cursor-pointer"
          >
            <Copy className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={onDelete}
            disabled={totalPages <= 1}
            title="Delete page"
            className="p-1 text-slate-500 hover:text-red-600 disabled:opacity-30 rounded hover:bg-red-50 cursor-pointer"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>
      </div>
    </div>
  );
};

const QUICK_COLORS = ['#0F172A', '#DC2626', '#1D4ED8', '#15803D', '#B45309'];
const SAVED_STAMPS_KEY = 'pdfpro_saved_stamps_v1';

export const EditorWorkspace: React.FC<EditorWorkspaceProps> = ({
  activeDoc,
  onOpenPdfFile,
  onLoadSamplePdf,
  onSwitchMode,
  onCommitBytesToDoc,
  savedSignatures,
  onSaveSignature,
  onDeleteSavedSignature,
  registerExportHandler,
  onExportStateChange,
}) => {
  const [pdfJsDoc, setPdfJsDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [pages, setPages] = useState<EditorPage[]>([]);
  const [activePageId, setActivePageId] = useState<string>('');
  const [zoom, setZoom] = useState<number>(1.05);
  const [activeTool, setActiveTool] = useState<EditorTool>('select');

  // Annotations + Undo/Redo history
  const [annotations, setAnnotations] = useState<PdfAnnotation[]>([]);
  const [undoStack, setUndoStack] = useState<PdfAnnotation[][]>([]);
  const [redoStack, setRedoStack] = useState<PdfAnnotation[][]>([]);
  const [selectedAnnId, setSelectedAnnId] = useState<string | null>(null);

  // Active tool defaults
  const [activeColor, setActiveColor] = useState('#0F172A');
  const [activeStrokeWidth, setActiveStrokeWidth] = useState(2.5);
  const [activeFontSize, setActiveFontSize] = useState(14);
  const [activeFontFamily, setActiveFontFamily] = useState<PdfFontChoice>('Helvetica');
  const [activeStampSpec, setActiveStampSpec] = useState<StampSpec>(STAMP_TEMPLATES[0]);
  const [activeShapeKind, setActiveShapeKind] = useState<ShapeKind>('rect');
  const [savedStamps, setSavedStamps] = useState<SavedStamp[]>(() => {
    try {
      const raw = localStorage.getItem(SAVED_STAMPS_KEY);
      return raw ? (JSON.parse(raw) as SavedStamp[]) : [];
    } catch {
      return [];
    }
  });

  // Modals / Upload triggers
  const [sigModalOpen, setSigModalOpen] = useState(false);
  const [stampModalOpen, setStampModalOpen] = useState(false);
  const [pendingPlacement, setPendingPlacement] = useState<{
    pageId: string;
    x: number;
    y: number;
  } | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [showMobileInspector, setShowMobileInspector] = useState(false);

  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const pendingImagePosRef = useRef<{ pageId: string; x: number; y: number } | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(SAVED_STAMPS_KEY, JSON.stringify(savedStamps));
    } catch {
      // Ignore storage quota errors
    }
  }, [savedStamps]);

  // Load PDF into pdf.js whenever activeDoc changes
  useEffect(() => {
    let cancelled = false;
    let loadedProxy: pdfjsLib.PDFDocumentProxy | null = null;

    if (!activeDoc) {
      setPdfJsDoc(null);
      setPages([]);
      setAnnotations([]);
      setUndoStack([]);
      setRedoStack([]);
      setSelectedAnnId(null);
      return;
    }

    setLoadError(null);
    Promise.all([
      loadPdfJsDocument(activeDoc.bytes, activeDoc.password),
      inspectPdfPages(activeDoc.bytes, activeDoc.password),
    ])
      .then(([proxy, inspectedPages]) => {
        if (cancelled) {
          destroyPdfJsDocument(proxy);
          return;
        }
        loadedProxy = proxy;
        setPdfJsDoc(proxy);
        setPages(inspectedPages);
        setActivePageId(inspectedPages[0]?.id || '');
        setAnnotations([]);
        setUndoStack([]);
        setRedoStack([]);
        setSelectedAnnId(null);
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(
            err instanceof Error
              ? err.message
              : 'Could not open this PDF. If it is password-protected, try an unencrypted copy.',
          );
        }
      });

    return () => {
      cancelled = true;
      if (loadedProxy) destroyPdfJsDocument(loadedProxy);
    };
  }, [activeDoc]);

  const commitAnnotations = useCallback(
    (updater: (prev: PdfAnnotation[]) => PdfAnnotation[]) => {
      setAnnotations((prev) => {
        const next = updater(prev);
        setUndoStack((u) => [...u.slice(-30), prev]);
        setRedoStack([]);
        return next;
      });
    },
    [],
  );

  const handleAddAnnotation = useCallback(
    (ann: PdfAnnotation) => {
      commitAnnotations((prev) => [...prev, ann]);
    },
    [commitAnnotations],
  );

  const handleUpdateAnnotation = useCallback(
    (id: string, patch: Partial<PdfAnnotation>) => {
      setAnnotations((prev) =>
        prev.map((a) => (a.id === id ? ({ ...a, ...patch } as PdfAnnotation) : a)),
      );
    },
    [],
  );

  const handleDeleteSelected = useCallback(() => {
    if (!selectedAnnId) return;
    commitAnnotations((prev) => prev.filter((a) => a.id !== selectedAnnId));
    setSelectedAnnId(null);
  }, [selectedAnnId, commitAnnotations]);

  const handleUndo = useCallback(() => {
    setUndoStack((prevUndo) => {
      if (prevUndo.length === 0) return prevUndo;
      const previous = prevUndo[prevUndo.length - 1];
      setAnnotations((cur) => {
        setRedoStack((r) => [...r, cur]);
        return previous;
      });
      setSelectedAnnId(null);
      return prevUndo.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setRedoStack((prevRedo) => {
      if (prevRedo.length === 0) return prevRedo;
      const next = prevRedo[prevRedo.length - 1];
      setAnnotations((cur) => {
        setUndoStack((u) => [...u, cur]);
        return next;
      });
      setSelectedAnnId(null);
      return prevRedo.slice(0, -1);
    });
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedAnnId) {
        e.preventDefault();
        handleDeleteSelected();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo, handleDeleteSelected, selectedAnnId]);

  const handleExportPdf = useCallback(async () => {
    if (!activeDoc || pages.length === 0) return;
    setIsExporting(true);
    onExportStateChange(true);
    try {
      const outBytes = await exportEditedPdf(activeDoc.bytes, pages, annotations);
      const baseName = activeDoc.name.replace(/\.pdf$/i, '');
      downloadBytes(outBytes, `${baseName}_edited.pdf`);
      setStatusMessage(`Exported ${baseName}_edited.pdf`);
      setTimeout(() => setStatusMessage(null), 3500);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to export PDF.');
    } finally {
      setIsExporting(false);
      onExportStateChange(false);
    }
  }, [activeDoc, pages, annotations, onExportStateChange]);

  useEffect(() => {
    if (activeDoc && pages.length > 0) {
      registerExportHandler(handleExportPdf);
    } else {
      registerExportHandler(null);
    }
    return () => registerExportHandler(null);
  }, [activeDoc, pages.length, handleExportPdf, registerExportHandler]);

  const handleProtectEditedPdf = async () => {
    if (!activeDoc) return;
    const outBytes = await exportEditedPdf(activeDoc.bytes, pages, annotations);
    onCommitBytesToDoc(outBytes, activeDoc.name);
    onSwitchMode('protect');
  };

  const handleInsertSignatureData = (dataUrl: string, label: string) => {
    const targetPageId = pendingPlacement?.pageId || activePageId || pages[0]?.id;
    if (!targetPageId) return;

    const img = new Image();
    img.onload = () => {
      const aspect = img.naturalHeight / Math.max(img.naturalWidth, 1);
      const w = 0.24;
      const h = Math.max(0.04, Math.min(0.18, w * aspect * 0.78));
      const x = pendingPlacement ? Math.max(0.02, Math.min(1 - w, pendingPlacement.x - w / 2)) : 0.12;
      const y = pendingPlacement ? Math.max(0.02, Math.min(1 - h, pendingPlacement.y - h / 2)) : 0.45;
      const id = `ann-${crypto.randomUUID().slice(0, 8)}`;

      handleAddAnnotation({
        id,
        pageId: targetPageId,
        type: 'signature',
        x,
        y,
        width: w,
        height: h,
        dataUrl,
        label,
      });
      setSelectedAnnId(id);
      setActiveTool('select');
      setPendingPlacement(null);
    };
    img.src = dataUrl;
  };

  const handleInsertDateStamp = () => {
    const targetPageId = activePageId || pages[0]?.id;
    if (!targetPageId) return;
    const today = new Date().toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
    const id = `ann-${crypto.randomUUID().slice(0, 8)}`;
    handleAddAnnotation({
      id,
      pageId: targetPageId,
      type: 'text',
      x: 0.52,
      y: 0.52,
      width: 0.26,
      height: 0.045,
      text: today,
      fontSize: 12,
      color: '#0F172A',
      fontFamily: 'Helvetica',
      bold: false,
    });
    setSelectedAnnId(id);
    setActiveTool('select');
  };

  const handleImageFilePicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const target = pendingImagePosRef.current || {
      pageId: activePageId || pages[0]?.id || '',
      x: 0.35,
      y: 0.35,
    };
    if (!target.pageId) return;

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const dataUrl = reader.result;
      const img = new Image();
      img.onload = () => {
        const aspect = img.naturalHeight / Math.max(img.naturalWidth, 1);
        const w = 0.26;
        const h = Math.max(0.05, Math.min(0.4, w * aspect * 0.78));
        const id = `ann-${crypto.randomUUID().slice(0, 8)}`;
        handleAddAnnotation({
          id,
          pageId: target.pageId,
          type: 'image',
          x: Math.max(0.02, Math.min(1 - w, target.x - w / 2)),
          y: Math.max(0.02, Math.min(1 - h, target.y - h / 2)),
          width: w,
          height: h,
          dataUrl,
          fileName: file.name,
        });
        setSelectedAnnId(id);
        setActiveTool('select');
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const selectedAnnotation = annotations.find((a) => a.id === selectedAnnId) || null;
  const activePageIndex = Math.max(
    0,
    pages.findIndex((p) => p.id === activePageId),
  );

  // Empty welcome workbench
  if (!activeDoc || !pdfJsDoc) {
    return (
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          const f = e.dataTransfer.files?.[0];
          if (f && (f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'))) {
            onOpenPdfFile(f);
          }
        }}
        className="max-w-6xl mx-auto px-6 py-12"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          {/* Left Hero Column */}
          <div className="lg:col-span-7 flex flex-col justify-between bg-white border border-slate-200 rounded-xl p-8 sm:p-10">
            <div className="space-y-5">
              <div className="text-xs font-medium text-slate-500">
                100% browser-based · Free with no subscription · Files never leave your device
              </div>

              <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 leading-[1.12] [text-wrap:balance]">
                Edit, sign, create, and protect PDFs in seconds.
              </h1>

              <p className="text-base text-slate-600 leading-relaxed max-w-xl">
                Open any PDF to place signatures, edit text, draw annotations, redact sensitive
                sections, reorder pages, or lock documents with 128-bit password encryption.
              </p>

              {loadError && (
                <div className="p-3.5 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg">
                  {loadError}
                </div>
              )}

              <div
                className={`mt-4 border-2 border-dashed rounded-xl p-7 text-center transition-colors ${
                  dragOver
                    ? 'border-red-600 bg-red-50/50'
                    : 'border-slate-300 bg-slate-50/70 hover:bg-slate-50'
                }`}
              >
                <div className="flex flex-col items-center gap-3">
                  <div className="w-11 h-11 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-700">
                    <Upload className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      Drag and drop a PDF file here
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Or select a document from your computer to start editing and signing
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                    <label className="px-5 py-2.5 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap">
                      Choose PDF File
                      <input
                        type="file"
                        accept=".pdf,application/pdf"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) onOpenPdfFile(f);
                        }}
                        className="hidden"
                      />
                    </label>

                    <button
                      type="button"
                      onClick={onLoadSamplePdf}
                      className="px-5 py-2.5 text-sm font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Try Sample Agreement
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-6 mt-8 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
              <span>No file size limits · No watermarks · No account required</span>
              <span className="font-mono tabular-nums">Local WebAssembly &amp; Canvas Engine</span>
            </div>
          </div>

          {/* Right Quick Tools Column */}
          <div className="lg:col-span-5 flex flex-col justify-between gap-4">
            <button
              type="button"
              onClick={() => onSwitchMode('create')}
              className="flex-1 text-left bg-white border border-slate-200 hover:border-slate-400 rounded-xl p-6 transition-colors cursor-pointer group"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="font-display text-lg font-semibold text-slate-900 group-hover:text-red-600 transition-colors">
                    Create a New PDF
                  </h2>
                  <p className="text-sm text-slate-600 mt-1">
                    Compose formatted documents from scratch or compile PNG and JPEG images into a
                    multi-page PDF.
                  </p>
                </div>
                <FilePlus2 className="w-5 h-5 text-slate-400 group-hover:text-red-600 shrink-0 mt-0.5" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => onSwitchMode('convert')}
              className="flex-1 text-left bg-white border border-slate-200 hover:border-slate-400 rounded-xl p-6 transition-colors cursor-pointer group"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="font-display text-lg font-semibold text-slate-900 group-hover:text-red-600 transition-colors">
                    Convert PDFs
                  </h2>
                  <p className="text-sm text-slate-600 mt-1">
                    Export PDF pages to high-DPI PNG/JPEG images, extract clean text, or turn text
                    and Markdown into PDFs.
                  </p>
                </div>
                <FileText className="w-5 h-5 text-slate-400 group-hover:text-red-600 shrink-0 mt-0.5" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => onSwitchMode('protect')}
              className="flex-1 text-left bg-white border border-slate-200 hover:border-slate-400 rounded-xl p-6 transition-colors cursor-pointer group"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="font-display text-lg font-semibold text-slate-900 group-hover:text-red-600 transition-colors">
                    Protect &amp; Encrypt PDF
                  </h2>
                  <p className="text-sm text-slate-600 mt-1">
                    Add 128-bit open passwords, printing/copying restrictions, diagonal watermarks,
                    and metadata stripping.
                  </p>
                </div>
                <Lock className="w-5 h-5 text-slate-400 group-hover:text-red-600 shrink-0 mt-0.5" />
              </div>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Active 3-Column Document Editor & Signer
  return (
    <div className="flex flex-col h-[calc(100vh-3.5rem)] overflow-hidden">
      {/* Hidden image input for Insert Image tool */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={handleImageFilePicked}
        className="hidden"
      />

      {/* Secondary Tool Ribbon */}
      <div className="bg-white border-b border-slate-200 px-4 py-2 flex items-center justify-between gap-4 overflow-x-auto shrink-0">
        <div className="flex items-center gap-1 shrink-0">
          {(
            [
              { id: 'select', label: 'Select', icon: MousePointer2 },
              { id: 'text', label: 'Add Text', icon: Type },
              { id: 'signature', label: 'Sign', icon: PenTool },
              { id: 'draw', label: 'Draw', icon: Pen },
              { id: 'shape', label: 'Shape', icon: Square },
              { id: 'highlight', label: 'Highlight', icon: Highlighter },
              { id: 'redact', label: 'Redact', icon: Eraser },
              { id: 'stamp', label: 'Stamp', icon: Stamp },
              { id: 'image', label: 'Image', icon: ImagePlus },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = activeTool === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  if (t.id === 'signature') {
                    setPendingPlacement(null);
                    setSigModalOpen(true);
                  } else if (t.id === 'stamp') {
                    setActiveTool('stamp');
                    setStampModalOpen(true);
                  } else if (t.id === 'image') {
                    pendingImagePosRef.current = {
                      pageId: activePageId || pages[0]?.id || '',
                      x: 0.4,
                      y: 0.35,
                    };
                    imageInputRef.current?.click();
                  } else {
                    setActiveTool(t.id);
                  }
                }}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-red-600 text-white'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {statusMessage && (
            <span className="text-xs font-medium text-green-700 whitespace-nowrap">
              {statusMessage}
            </span>
          )}

          <div className="flex items-center gap-1 border-l border-slate-200 pl-3">
            <button
              type="button"
              onClick={handleUndo}
              disabled={undoStack.length === 0}
              title="Undo (Ctrl+Z)"
              className="p-1.5 text-slate-600 hover:text-slate-900 disabled:opacity-35 rounded hover:bg-slate-100 cursor-pointer"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={redoStack.length === 0}
              title="Redo (Ctrl+Y)"
              className="p-1.5 text-slate-600 hover:text-slate-900 disabled:opacity-35 rounded hover:bg-slate-100 cursor-pointer"
            >
              <Redo2 className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-1.5 border-l border-slate-200 pl-3">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.15).toFixed(2))))}
              aria-label="Zoom out"
              className="p-1.5 text-slate-600 hover:text-slate-900 rounded hover:bg-slate-100 cursor-pointer"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <span className="w-12 text-center text-xs font-mono font-medium text-slate-700 tabular-nums">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.15).toFixed(2))))}
              aria-label="Zoom in"
              className="p-1.5 text-slate-600 hover:text-slate-900 rounded hover:bg-slate-100 cursor-pointer"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
          </div>

          <div className="hidden sm:block text-xs font-mono text-slate-500 border-l border-slate-200 pl-3 tabular-nums whitespace-nowrap">
            Page {activePageIndex + 1} / {pages.length}
          </div>

          <button
            type="button"
            onClick={() => setShowMobileInspector((v) => !v)}
            className="lg:hidden px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap cursor-pointer"
          >
            {showMobileInspector ? 'Hide Panel' : 'Inspector'}
          </button>
        </div>
      </div>

      {/* Main 3-Column Editor Area */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left Page Thumbnails Rail */}
        <aside className="hidden md:flex w-52 bg-[#F8FAFC] border-r border-slate-200 flex-col shrink-0">
          <div className="px-3.5 py-2.5 border-b border-slate-200 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700">Pages</span>
            <span className="text-xs font-mono text-slate-500 tabular-nums">{pages.length}</span>
          </div>
          <div className="flex-1 overflow-y-auto studio-scroll p-3 space-y-2.5">
            {pages.map((p, idx) => (
              <PageThumbnail
                key={p.id}
                pdfJsDoc={pdfJsDoc}
                page={p}
                index={idx}
                totalPages={pages.length}
                isActive={p.id === activePageId}
                onSelect={() => {
                  setActivePageId(p.id);
                  document
                    .getElementById(`editor-page-${p.id}`)
                    ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
                onRotate={() =>
                  setPages((prev) =>
                    prev.map((item) =>
                      item.id === p.id ? { ...item, rotation: (item.rotation + 90) % 360 } : item,
                    ),
                  )
                }
                onMoveUp={() => {
                  if (idx === 0) return;
                  setPages((prev) => {
                    const copy = [...prev];
                    [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                    return copy;
                  });
                }}
                onMoveDown={() => {
                  if (idx === pages.length - 1) return;
                  setPages((prev) => {
                    const copy = [...prev];
                    [copy[idx], copy[idx + 1]] = [copy[idx + 1], copy[idx]];
                    return copy;
                  });
                }}
                onDuplicate={() => {
                  const dup: EditorPage = {
                    ...p,
                    id: `page-dup-${crypto.randomUUID().slice(0, 8)}`,
                  };
                  setPages((prev) => {
                    const copy = [...prev];
                    copy.splice(idx + 1, 0, dup);
                    return copy;
                  });
                }}
                onDelete={() => {
                  if (pages.length <= 1) return;
                  setPages((prev) => prev.filter((item) => item.id !== p.id));
                  setAnnotations((prev) => prev.filter((a) => a.pageId !== p.id));
                }}
              />
            ))}
          </div>

          <div className="p-2.5 border-t border-slate-200 bg-white">
            <button
              type="button"
              onClick={() => {
                const refPage = pages[activePageIndex] || pages[pages.length - 1];
                const newPage: EditorPage = {
                  id: `page-blank-${crypto.randomUUID().slice(0, 8)}`,
                  sourcePageIndex: -1,
                  rotation: 0,
                  widthPt: refPage ? refPage.widthPt : 612,
                  heightPt: refPage ? refPage.heightPt : 792,
                };
                setPages((prev) => {
                  const copy = [...prev];
                  copy.splice(activePageIndex + 1, 0, newPage);
                  return copy;
                });
                setActivePageId(newPage.id);
                setTimeout(() => {
                  document
                    .getElementById(`editor-page-${newPage.id}`)
                    ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }, 60);
              }}
              className="w-full flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-semibold text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Blank Page</span>
            </button>
          </div>
        </aside>

        {/* Center Document Scroll Canvas */}
        <main className="flex-1 bg-[#EAECEF] overflow-auto studio-scroll p-6 sm:p-10">
          <div className="flex flex-col items-center gap-8 min-w-fit">
            {pages.map((p, idx) => (
              <PdfPageSurface
                key={p.id}
                pdfJsDoc={pdfJsDoc}
                page={p}
                pageNumber={idx + 1}
                zoom={zoom}
                activeTool={activeTool}
                annotations={annotations.filter((a) => a.pageId === p.id)}
                selectedAnnotationId={selectedAnnId}
                activeColor={activeColor}
                activeStrokeWidth={activeStrokeWidth}
                activeFontSize={activeFontSize}
                activeFontFamily={activeFontFamily}
                activeStampSpec={activeStampSpec}
                activeShapeKind={activeShapeKind}
                onSelectAnnotation={setSelectedAnnId}
                onAddAnnotation={handleAddAnnotation}
                onUpdateAnnotation={handleUpdateAnnotation}
                onPageVisible={setActivePageId}
                onRequestImageUpload={(pageId, x, y) => {
                  pendingImagePosRef.current = { pageId, x, y };
                  imageInputRef.current?.click();
                }}
                onRequestSignatureModal={(pageId, x, y) => {
                  setPendingPlacement({ pageId, x, y });
                  setSigModalOpen(true);
                }}
              />
            ))}
          </div>
        </main>

        {/* Right Inspector Panel */}
        <aside
          className={`${
            showMobileInspector ? 'flex fixed inset-y-14 right-0 z-30 shadow-xl' : 'hidden'
          } lg:static lg:shadow-none lg:flex w-72 bg-white border-l border-slate-200 flex-col shrink-0`}
        >
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-xs font-semibold text-slate-900">
              {selectedAnnotation ? 'Selected Element' : 'Document Inspector'}
            </h2>
            <button
              type="button"
              onClick={() => setShowMobileInspector(false)}
              className="lg:hidden text-xs font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              Close
            </button>
          </div>

          <div className="flex-1 overflow-y-auto studio-scroll p-4 space-y-5">
            {selectedAnnotation ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span className="capitalize font-medium text-slate-800">
                    {selectedAnnotation.type}
                  </span>
                  <button
                    type="button"
                    onClick={handleDeleteSelected}
                    className="flex items-center gap-1 text-red-600 hover:text-red-700 font-medium cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Remove
                  </button>
                </div>

                {selectedAnnotation.type === 'text' && (
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Text Content
                      </label>
                      <textarea
                        rows={3}
                        value={selectedAnnotation.text}
                        onChange={(e) =>
                          handleUpdateAnnotation(selectedAnnotation.id, { text: e.target.value })
                        }
                        className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-red-600"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          Font
                        </label>
                        <select
                          value={selectedAnnotation.fontFamily}
                          onChange={(e) =>
                            handleUpdateAnnotation(selectedAnnotation.id, {
                              fontFamily: e.target.value as PdfFontChoice,
                            })
                          }
                          className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                        >
                          <option value="Helvetica">Sans (Helvetica)</option>
                          <option value="TimesRoman">Serif (Times)</option>
                          <option value="Courier">Mono (Courier)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          Size (pt)
                        </label>
                        <input
                          type="number"
                          min={8}
                          max={72}
                          value={selectedAnnotation.fontSize}
                          onChange={(e) =>
                            handleUpdateAnnotation(selectedAnnotation.id, {
                              fontSize: Math.max(8, Math.min(72, Number(e.target.value) || 12)),
                            })
                          }
                          className="w-full px-2 py-1.5 text-xs font-mono border border-slate-300 rounded-md tabular-nums"
                        />
                      </div>
                    </div>

                    <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedAnnotation.bold}
                        onChange={(e) =>
                          handleUpdateAnnotation(selectedAnnotation.id, { bold: e.target.checked })
                        }
                        className="rounded border-slate-300 accent-red-600"
                      />
                      Bold weight
                    </label>

                    <div>
                      <span className="block text-xs font-medium text-slate-600 mb-1.5">Color</span>
                      <div className="flex items-center gap-2">
                        {QUICK_COLORS.map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => handleUpdateAnnotation(selectedAnnotation.id, { color: c })}
                            className={`w-6 h-6 rounded-full border-2 cursor-pointer ${
                              selectedAnnotation.color === c
                                ? 'border-slate-900 scale-110'
                                : 'border-slate-200'
                            }`}
                            style={{ backgroundColor: c }}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {selectedAnnotation.type === 'stamp' && (
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Stamp Label
                      </label>
                      <input
                        type="text"
                        value={selectedAnnotation.text}
                        onChange={(e) =>
                          handleUpdateAnnotation(selectedAnnotation.id, {
                            text: e.target.value.toUpperCase(),
                          })
                        }
                        className="w-full px-2.5 py-1.5 text-xs font-semibold uppercase border border-slate-300 rounded-md"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Sub-line / Date
                      </label>
                      <input
                        type="text"
                        value={selectedAnnotation.subText || ''}
                        onChange={(e) =>
                          handleUpdateAnnotation(selectedAnnotation.id, {
                            subText: e.target.value.toUpperCase() || undefined,
                          })
                        }
                        placeholder="Optional date or note"
                        className="w-full px-2.5 py-1.5 text-xs uppercase border border-slate-300 rounded-md"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Frame Style
                      </label>
                      <select
                        value={selectedAnnotation.variant}
                        onChange={(e) =>
                          handleUpdateAnnotation(selectedAnnotation.id, {
                            variant: e.target.value as StampVariant,
                          })
                        }
                        className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                      >
                        <option value="outline">Outline</option>
                        <option value="double">Double Frame</option>
                        <option value="solid">Solid Fill</option>
                        <option value="dashed">Dashed</option>
                      </select>
                    </div>

                    <label className="block text-xs text-slate-600">
                      Tilt Angle ({selectedAnnotation.rotation}°)
                      <input
                        type="range"
                        min={-15}
                        max={15}
                        step={1}
                        value={selectedAnnotation.rotation}
                        onChange={(e) =>
                          handleUpdateAnnotation(selectedAnnotation.id, {
                            rotation: Number(e.target.value),
                          })
                        }
                        className="w-full mt-1 accent-red-600"
                      />
                    </label>

                    <div className="flex items-center gap-2">
                      {QUICK_COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => handleUpdateAnnotation(selectedAnnotation.id, { color: c })}
                          className={`w-6 h-6 rounded-full border-2 cursor-pointer ${
                            selectedAnnotation.color === c
                              ? 'border-slate-900 scale-110'
                              : 'border-slate-200'
                          }`}
                          style={{ backgroundColor: c }}
                        />
                      ))}
                    </div>
                  </div>
                )}

                {selectedAnnotation.type === 'shape' && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: 'rect', label: 'Box' },
                          { id: 'circle', label: 'Circle' },
                          { id: 'check', label: 'Check' },
                        ] as const
                      ).map((sh) => (
                        <button
                          key={sh.id}
                          type="button"
                          onClick={() =>
                            handleUpdateAnnotation(selectedAnnotation.id, { shape: sh.id })
                          }
                          className={`py-1.5 text-xs font-semibold rounded border cursor-pointer ${
                            selectedAnnotation.shape === sh.id
                              ? 'border-red-600 bg-red-50 text-red-700'
                              : 'border-slate-200 text-slate-700'
                          }`}
                        >
                          {sh.label}
                        </button>
                      ))}
                    </div>
                    <label className="block text-xs text-slate-600">
                      Stroke ({selectedAnnotation.strokeWidth} pt)
                      <input
                        type="range"
                        min={1}
                        max={8}
                        step={0.5}
                        value={selectedAnnotation.strokeWidth}
                        onChange={(e) =>
                          handleUpdateAnnotation(selectedAnnotation.id, {
                            strokeWidth: Number(e.target.value),
                          })
                        }
                        className="w-full mt-1 accent-red-600"
                      />
                    </label>
                    <div className="flex items-center gap-2">
                      {QUICK_COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => handleUpdateAnnotation(selectedAnnotation.id, { color: c })}
                          className={`w-6 h-6 rounded-full border-2 cursor-pointer ${
                            selectedAnnotation.color === c
                              ? 'border-slate-900 scale-110'
                              : 'border-slate-200'
                          }`}
                          style={{ backgroundColor: c }}
                        />
                      ))}
                    </div>
                  </div>
                )}

                {(selectedAnnotation.type === 'signature' ||
                  selectedAnnotation.type === 'image') && (
                  <p className="text-xs text-slate-500 leading-relaxed">
                    Drag the item to position it on the page, or drag the bottom-right corner
                    handle to resize.
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-5">
                {/* Active tool configuration */}
                {(activeTool === 'text' ||
                  activeTool === 'draw' ||
                  activeTool === 'stamp' ||
                  activeTool === 'shape') && (
                  <div className="space-y-3 pb-4 border-b border-slate-100">
                    <div className="text-xs font-semibold text-slate-800 capitalize">
                      Tool Settings ({activeTool})
                    </div>

                    {activeTool === 'stamp' && (
                      <div className="space-y-2.5">
                        <div className="p-3 border border-slate-200 rounded-lg bg-slate-50 flex items-center justify-center">
                          <StampPreviewBadge stamp={activeStampSpec} compact />
                        </div>
                        <button
                          type="button"
                          onClick={() => setStampModalOpen(true)}
                          className="w-full px-3 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                        >
                          Templates &amp; Custom Stamp…
                        </button>
                        <div className="flex flex-wrap gap-1.5">
                          {STAMP_TEMPLATES.slice(0, 6).map((preset) => (
                            <button
                              key={preset.text}
                              type="button"
                              onClick={() => setActiveStampSpec(preset)}
                              className={`px-2 py-1 text-[11px] font-semibold rounded border cursor-pointer ${
                                activeStampSpec.text === preset.text
                                  ? 'border-red-600 bg-red-50 text-red-700'
                                  : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              {preset.text}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {activeTool === 'shape' && (
                      <div className="space-y-2.5">
                        <div className="grid grid-cols-3 gap-1.5">
                          {(
                            [
                              { id: 'rect', label: 'Box', icon: Square },
                              { id: 'circle', label: 'Circle', icon: Circle },
                              { id: 'check', label: 'Check', icon: Check },
                            ] as const
                          ).map((sh) => {
                            const Icon = sh.icon;
                            return (
                              <button
                                key={sh.id}
                                type="button"
                                onClick={() => setActiveShapeKind(sh.id)}
                                className={`flex flex-col items-center gap-1 py-2 text-[11px] font-semibold rounded-md border cursor-pointer ${
                                  activeShapeKind === sh.id
                                    ? 'border-red-600 bg-red-50 text-red-700'
                                    : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                                }`}
                              >
                                <Icon className="w-3.5 h-3.5" />
                                <span>{sh.label}</span>
                              </button>
                            );
                          })}
                        </div>
                        <label className="block text-xs text-slate-600">
                          Stroke thickness ({activeStrokeWidth} pt)
                          <input
                            type="range"
                            min={1}
                            max={8}
                            step={0.5}
                            value={activeStrokeWidth}
                            onChange={(e) => setActiveStrokeWidth(Number(e.target.value))}
                            className="w-full mt-1 accent-red-600"
                          />
                        </label>
                      </div>
                    )}

                    {activeTool === 'text' && (
                      <div className="grid grid-cols-2 gap-2">
                        <select
                          value={activeFontFamily}
                          onChange={(e) => setActiveFontFamily(e.target.value as PdfFontChoice)}
                          className="px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                        >
                          <option value="Helvetica">Sans</option>
                          <option value="TimesRoman">Serif</option>
                          <option value="Courier">Mono</option>
                        </select>
                        <input
                          type="number"
                          min={8}
                          max={48}
                          value={activeFontSize}
                          onChange={(e) => setActiveFontSize(Number(e.target.value) || 14)}
                          className="px-2 py-1.5 text-xs font-mono border border-slate-300 rounded-md tabular-nums"
                        />
                      </div>
                    )}

                    {activeTool === 'draw' && (
                      <label className="block text-xs text-slate-600">
                        Stroke thickness ({activeStrokeWidth} pt)
                        <input
                          type="range"
                          min={1}
                          max={8}
                          step={0.5}
                          value={activeStrokeWidth}
                          onChange={(e) => setActiveStrokeWidth(Number(e.target.value))}
                          className="w-full mt-1 accent-red-600"
                        />
                      </label>
                    )}

                    {activeTool !== 'stamp' && (
                      <div className="flex items-center gap-2">
                        {QUICK_COLORS.map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => setActiveColor(c)}
                            className={`w-6 h-6 rounded-full border-2 cursor-pointer ${
                              activeColor === c ? 'border-slate-900 scale-110' : 'border-slate-200'
                            }`}
                            style={{ backgroundColor: c }}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Document metadata summary */}
                <div className="space-y-2 text-xs">
                  <div className="font-semibold text-slate-800 truncate" title={activeDoc.name}>
                    {activeDoc.name}
                  </div>
                  <div className="text-slate-500 tabular-nums">
                    {pages.length} {pages.length === 1 ? 'page' : 'pages'} ·{' '}
                    {formatBytes(activeDoc.fileSize)} · {annotations.length}{' '}
                    {annotations.length === 1 ? 'edit' : 'edits'}
                  </div>
                </div>

                {/* Quick Sign & Edit Actions */}
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <div className="text-xs font-semibold text-slate-700 mb-1.5">Quick Insert</div>
                  <button
                    type="button"
                    onClick={() => {
                      setPendingPlacement(null);
                      setSigModalOpen(true);
                    }}
                    className="w-full flex items-center justify-between px-3 py-2 text-xs font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors cursor-pointer"
                  >
                    <span>Place Signature</span>
                    <PenTool className="w-3.5 h-3.5 text-slate-500" />
                  </button>

                  <button
                    type="button"
                    onClick={handleInsertDateStamp}
                    className="w-full flex items-center justify-between px-3 py-2 text-xs font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors cursor-pointer"
                  >
                    <span>Insert Today&apos;s Date</span>
                    <Type className="w-3.5 h-3.5 text-slate-500" />
                  </button>

                  <button
                    type="button"
                    onClick={handleProtectEditedPdf}
                    className="w-full flex items-center justify-between px-3 py-2 text-xs font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors cursor-pointer"
                  >
                    <span>Password-Protect This PDF</span>
                    <Lock className="w-3.5 h-3.5 text-slate-500" />
                  </button>
                </div>

                {/* Replace file */}
                <div className="pt-2 border-t border-slate-100">
                  <label className="block w-full text-center px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 hover:border-slate-300 rounded-lg cursor-pointer transition-colors">
                    Open Another PDF
                    <input
                      type="file"
                      accept=".pdf,application/pdf"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) onOpenPdfFile(f);
                      }}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>
            )}
          </div>

          <div className="p-4 border-t border-slate-200 bg-slate-50/70">
            <button
              type="button"
              disabled={isExporting}
              onClick={handleExportPdf}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isExporting ? 'Generating PDF…' : 'Download Edited PDF'}</span>
            </button>
          </div>
        </aside>
      </div>

      <SignatureModal
        isOpen={sigModalOpen}
        onClose={() => {
          setSigModalOpen(false);
          setPendingPlacement(null);
        }}
        onInsertSignature={handleInsertSignatureData}
        savedSignatures={savedSignatures}
        onSaveSignature={onSaveSignature}
        onDeleteSavedSignature={onDeleteSavedSignature}
      />

      <StampModal
        isOpen={stampModalOpen}
        onClose={() => setStampModalOpen(false)}
        onSelectStamp={(stamp) => {
          setActiveStampSpec(stamp);
          setActiveTool('stamp');
        }}
        savedStamps={savedStamps}
        onSaveStamp={(st) => setSavedStamps((prev) => [st, ...prev].slice(0, 16))}
        onDeleteSavedStamp={(id) =>
          setSavedStamps((prev) => prev.filter((item) => item.id !== id))
        }
      />
    </div>
  );
};
