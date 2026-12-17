import React, { useCallback, useEffect, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  Circle,
  Download,
  Eraser,
  FileEdit,
  Highlighter,
  Minus,
  Pen,
  Plus,
  Redo2,
  Square,
  Trash2,
  Undo2,
} from 'lucide-react';
import type { PageOrientation, PaperSize } from '../types/pdf';
import { downloadBytes, imagesToPdf, PAPER_DIMENSIONS } from '../utils/pdfEngine';

interface DrawCanvasBuilderProps {
  onOpenGeneratedInEditor: (bytes: Uint8Array, name: string) => void;
}

type DrawTool = 'pen' | 'highlighter' | 'line' | 'rect' | 'circle' | 'eraser';
type PaperPattern = 'blank' | 'lined' | 'dots' | 'grid';

interface SketchPage {
  id: string;
  /** Stored transparent/ink layer dataUrl (or full rendered canvas dataUrl) */
  dataUrl: string | null;
}

const COLORS = [
  { label: 'Ink Black', value: '#0F172A' },
  { label: 'Royal Navy', value: '#1D4ED8' },
  { label: 'Crimson', value: '#DC2626' },
  { label: 'Forest Green', value: '#15803D' },
  { label: 'Amber', value: '#D97706' },
];

function drawPaperBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  pattern: PaperPattern,
) {
  ctx.save();
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  if (pattern === 'lined') {
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    const step = 38;
    for (let y = 76; y < height - 30; y += step) {
      ctx.beginPath();
      ctx.moveTo(40, y);
      ctx.lineTo(width - 40, y);
      ctx.stroke();
    }
    // Subtle left margin rule
    ctx.strokeStyle = '#FECACA';
    ctx.beginPath();
    ctx.moveTo(84, 30);
    ctx.lineTo(84, height - 30);
    ctx.stroke();
  } else if (pattern === 'grid') {
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    const step = 34;
    for (let x = 0; x <= width; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 0; y <= height; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
  } else if (pattern === 'dots') {
    ctx.fillStyle = '#CBD5E1';
    const step = 32;
    for (let x = step; x < width; x += step) {
      for (let y = step; y < height; y += step) {
        ctx.beginPath();
        ctx.arc(x, y, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();
}

export const DrawCanvasBuilder: React.FC<DrawCanvasBuilderProps> = ({
  onOpenGeneratedInEditor,
}) => {
  const [paperSize, setPaperSize] = useState<PaperSize>('Letter');
  const [orientation, setOrientation] = useState<PageOrientation>('portrait');
  const [pattern, setPattern] = useState<PaperPattern>('blank');

  const [tool, setTool] = useState<DrawTool>('pen');
  const [color, setColor] = useState('#0F172A');
  const [strokeWidth, setStrokeWidth] = useState(4);
  const [fileName, setFileName] = useState('sketch-document');

  const [pages, setPages] = useState<SketchPage[]>([{ id: 'sketch-1', dataUrl: null }]);
  const [activePageIdx, setActivePageIdx] = useState(0);
  const [isExporting, setIsExporting] = useState(false);

  // Undo/Redo stacks per page index
  const [undoCount, setUndoCount] = useState(0);
  const [redoCount, setRedoCount] = useState(0);
  const undoStackRef = useRef<ImageData[]>([]);
  const redoStackRef = useRef<ImageData[]>([]);

  // High-res internal canvas dimensions (2x PDF points)
  const dims = PAPER_DIMENSIONS[paperSize];
  const ptW = orientation === 'portrait' ? dims.width : dims.height;
  const ptH = orientation === 'portrait' ? dims.height : dims.width;
  const canvasW = Math.round(ptW * 2);
  const canvasH = Math.round(ptH * 2);

  // Display CSS dimensions scaled cleanly to fit viewport
  const displayMaxW = orientation === 'portrait' ? 560 : 720;
  const displayW = displayMaxW;
  const displayH = Math.round((displayMaxW * canvasH) / canvasW);

  const inkCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const isDrawingRef = useRef(false);
  const startPosRef = useRef<{ x: number; y: number } | null>(null);
  const lastPosRef = useRef<{ x: number; y: number } | null>(null);

  // Draw background pattern canvas
  useEffect(() => {
    const bg = bgCanvasRef.current;
    if (!bg) return;
    bg.width = canvasW;
    bg.height = canvasH;
    const ctx = bg.getContext('2d');
    if (ctx) drawPaperBackground(ctx, canvasW, canvasH, pattern);
  }, [canvasW, canvasH, pattern]);

  // Sync ink canvas when activePageIdx or canvas dimensions change
  useEffect(() => {
    const ink = inkCanvasRef.current;
    const prev = previewCanvasRef.current;
    if (!ink || !prev) return;
    ink.width = canvasW;
    ink.height = canvasH;
    prev.width = canvasW;
    prev.height = canvasH;

    const ctx = ink.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvasW, canvasH);

    undoStackRef.current = [];
    redoStackRef.current = [];
    setUndoCount(0);
    setRedoCount(0);

    const saved = pages[activePageIdx]?.dataUrl;
    if (saved) {
      const img = new Image();
      img.onload = () => {
        ctx.drawImage(img, 0, 0, canvasW, canvasH);
      };
      img.src = saved;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePageIdx, canvasW, canvasH]);

  const persistCurrentPage = useCallback(() => {
    const ink = inkCanvasRef.current;
    if (!ink) return;
    const dataUrl = ink.toDataURL('image/png');
    setPages((prev) => prev.map((p, idx) => (idx === activePageIdx ? { ...p, dataUrl } : p)));
  }, [activePageIdx]);

  const pushUndoSnapshot = () => {
    const ink = inkCanvasRef.current;
    const ctx = ink?.getContext('2d');
    if (!ink || !ctx) return;
    const snap = ctx.getImageData(0, 0, ink.width, ink.height);
    undoStackRef.current = [...undoStackRef.current.slice(-24), snap];
    redoStackRef.current = [];
    setUndoCount(undoStackRef.current.length);
    setRedoCount(0);
  };

  const handleUndo = () => {
    const ink = inkCanvasRef.current;
    const ctx = ink?.getContext('2d');
    if (!ink || !ctx || undoStackRef.current.length === 0) return;

    const current = ctx.getImageData(0, 0, ink.width, ink.height);
    redoStackRef.current = [...redoStackRef.current, current];

    const previous = undoStackRef.current[undoStackRef.current.length - 1];
    undoStackRef.current = undoStackRef.current.slice(0, -1);
    ctx.putImageData(previous, 0, 0);

    setUndoCount(undoStackRef.current.length);
    setRedoCount(redoStackRef.current.length);
    persistCurrentPage();
  };

  const handleRedo = () => {
    const ink = inkCanvasRef.current;
    const ctx = ink?.getContext('2d');
    if (!ink || !ctx || redoStackRef.current.length === 0) return;

    const current = ctx.getImageData(0, 0, ink.width, ink.height);
    undoStackRef.current = [...undoStackRef.current, current];

    const next = redoStackRef.current[redoStackRef.current.length - 1];
    redoStackRef.current = redoStackRef.current.slice(0, -1);
    ctx.putImageData(next, 0, 0);

    setUndoCount(undoStackRef.current.length);
    setRedoCount(redoStackRef.current.length);
    persistCurrentPage();
  };

  const handleClearPage = () => {
    const ink = inkCanvasRef.current;
    const ctx = ink?.getContext('2d');
    if (!ink || !ctx) return;
    pushUndoSnapshot();
    ctx.clearRect(0, 0, ink.width, ink.height);
    persistCurrentPage();
  };

  const getCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvasW,
      y: ((e.clientY - rect.top) / rect.height) * canvasH,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const pos = getCoords(e);
    isDrawingRef.current = true;
    startPosRef.current = pos;
    lastPosRef.current = pos;
    pushUndoSnapshot();

    if (tool === 'pen' || tool === 'highlighter' || tool === 'eraser') {
      const ink = inkCanvasRef.current;
      const ctx = ink?.getContext('2d');
      if (!ctx) return;
      ctx.save();
      if (tool === 'eraser') {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.fillStyle = '#000000';
      } else if (tool === 'highlighter') {
        ctx.globalAlpha = 0.28;
        ctx.fillStyle = color;
      } else {
        ctx.fillStyle = color;
      }
      const radius = (tool === 'highlighter' ? strokeWidth * 3.2 : strokeWidth) / 2;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, radius * 1.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !lastPosRef.current || !startPosRef.current) return;
    const pos = getCoords(e);

    if (tool === 'pen' || tool === 'highlighter' || tool === 'eraser') {
      const ink = inkCanvasRef.current;
      const ctx = ink?.getContext('2d');
      if (!ctx) return;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (tool === 'eraser') {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = strokeWidth * 3.5;
      } else if (tool === 'highlighter') {
        ctx.globalAlpha = 0.26;
        ctx.strokeStyle = color;
        ctx.lineWidth = strokeWidth * 4.5;
      } else {
        ctx.strokeStyle = color;
        ctx.lineWidth = strokeWidth * 1.4;
      }
      ctx.beginPath();
      ctx.moveTo(lastPosRef.current.x, lastPosRef.current.y);
      ctx.lineTo(pos.x, pos.y);
      ctx.stroke();
      ctx.restore();
      lastPosRef.current = pos;
    } else {
      // Shape preview on overlay canvas
      const prev = previewCanvasRef.current;
      const ctx = prev?.getContext('2d');
      if (!prev || !ctx) return;
      ctx.clearRect(0, 0, prev.width, prev.height);
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = strokeWidth * 1.4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const sx = startPosRef.current.x;
      const sy = startPosRef.current.y;

      if (tool === 'line') {
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(pos.x, pos.y);
        ctx.stroke();
      } else if (tool === 'rect') {
        ctx.strokeRect(sx, sy, pos.x - sx, pos.y - sy);
      } else if (tool === 'circle') {
        const rx = Math.abs(pos.x - sx) / 2;
        const ry = Math.abs(pos.y - sy) / 2;
        const cx = (sx + pos.x) / 2;
        const cy = (sy + pos.y) / 2;
        ctx.beginPath();
        ctx.ellipse(cx, cy, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !startPosRef.current) return;
    isDrawingRef.current = false;

    if (tool === 'line' || tool === 'rect' || tool === 'circle') {
      const pos = getCoords(e);
      const prev = previewCanvasRef.current;
      const prevCtx = prev?.getContext('2d');
      if (prev && prevCtx) prevCtx.clearRect(0, 0, prev.width, prev.height);

      const ink = inkCanvasRef.current;
      const ctx = ink?.getContext('2d');
      if (ctx) {
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = strokeWidth * 1.4;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        const sx = startPosRef.current.x;
        const sy = startPosRef.current.y;

        if (tool === 'line') {
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(pos.x, pos.y);
          ctx.stroke();
        } else if (tool === 'rect') {
          ctx.strokeRect(sx, sy, pos.x - sx, pos.y - sy);
        } else if (tool === 'circle') {
          const rx = Math.abs(pos.x - sx) / 2;
          const ry = Math.abs(pos.y - sy) / 2;
          const cx = (sx + pos.x) / 2;
          const cy = (sy + pos.y) / 2;
          ctx.beginPath();
          ctx.ellipse(cx, cy, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    startPosRef.current = null;
    lastPosRef.current = null;
    persistCurrentPage();
  };

  const flattenPageToDataUrl = async (
    pageDataUrl: string | null,
    format: 'image/png' | 'image/jpeg',
  ): Promise<string> => {
    const out = document.createElement('canvas');
    out.width = canvasW;
    out.height = canvasH;
    const ctx = out.getContext('2d');
    if (!ctx) return '';

    drawPaperBackground(ctx, canvasW, canvasH, pattern);

    if (pageDataUrl) {
      await new Promise<void>((resolve) => {
        const im = new Image();
        im.onload = () => {
          ctx.drawImage(im, 0, 0, canvasW, canvasH);
          resolve();
        };
        im.onerror = () => resolve();
        im.src = pageDataUrl;
      });
    }

    return out.toDataURL(format, 0.94);
  };

  const getUpdatedPagesSnapshot = (): SketchPage[] => {
    const currentUrl = inkCanvasRef.current?.toDataURL('image/png') || null;
    return pages.map((p, idx) => (idx === activePageIdx ? { ...p, dataUrl: currentUrl } : p));
  };

  const handleExportPdf = async (openInEditor: boolean) => {
    setIsExporting(true);
    try {
      const latestPages = getUpdatedPagesSnapshot();
      const renderedImages: Array<{ dataUrl: string; name: string }> = [];
      for (let i = 0; i < latestPages.length; i++) {
        const flattened = await flattenPageToDataUrl(latestPages[i].dataUrl, 'image/png');
        renderedImages.push({ dataUrl: flattened, name: `page-${i + 1}.png` });
      }
      const pdfBytes = await imagesToPdf(renderedImages, paperSize, 'full');
      const cleanName = `${fileName.trim().replace(/\.pdf$/i, '') || 'sketch'}.pdf`;
      if (openInEditor) {
        onOpenGeneratedInEditor(pdfBytes, cleanName);
      } else {
        downloadBytes(pdfBytes, cleanName);
      }
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportImages = async (format: 'image/png' | 'image/jpeg') => {
    setIsExporting(true);
    try {
      const latestPages = getUpdatedPagesSnapshot();
      const ext = format === 'image/png' ? 'png' : 'jpg';
      const base = fileName.trim().replace(/\.pdf$/i, '') || 'sketch';

      if (latestPages.length === 1) {
        const url = await flattenPageToDataUrl(latestPages[0].dataUrl, format);
        const res = await fetch(url);
        const buf = new Uint8Array(await res.arrayBuffer());
        downloadBytes(buf, `${base}.${ext}`, format);
      } else {
        const zip = new JSZip();
        for (let i = 0; i < latestPages.length; i++) {
          const url = await flattenPageToDataUrl(latestPages[i].dataUrl, format);
          const b64 = url.split(',')[1];
          zip.file(`${base}_page_${String(i + 1).padStart(2, '0')}.${ext}`, b64, { base64: true });
        }
        const blob = await zip.generateAsync({ type: 'blob' });
        downloadBytes(blob, `${base}_${ext}s.zip`, 'application/zip');
      }
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Controls & Export Panel */}
      <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Document Filename
          </label>
          <input
            type="text"
            value={fileName}
            onChange={(e) => setFileName(e.target.value)}
            placeholder="sketch-document"
            className="w-full px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg focus:outline-none focus:border-red-600"
          />
        </div>

        {/* Drawing Tool Picker */}
        <div className="space-y-2">
          <div className="text-xs font-semibold text-slate-700">Drawing Tools</div>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { id: 'pen', label: 'Pen', icon: Pen },
                { id: 'highlighter', label: 'Marker', icon: Highlighter },
                { id: 'line', label: 'Line', icon: Minus },
                { id: 'rect', label: 'Box', icon: Square },
                { id: 'circle', label: 'Circle', icon: Circle },
                { id: 'eraser', label: 'Eraser', icon: Eraser },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              const active = tool === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTool(t.id)}
                  className={`flex items-center justify-center gap-1.5 py-2 px-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                    active
                      ? 'bg-red-600 text-white border-red-600'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Ink Color & Thickness */}
        <div className="space-y-3 pt-2 border-t border-slate-100">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700">Ink Color</span>
            <div className="flex items-center gap-1.5">
              {COLORS.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  onClick={() => setColor(c.value)}
                  aria-label={c.label}
                  className={`w-6 h-6 rounded-full border-2 cursor-pointer transition-transform ${
                    color === c.value ? 'border-slate-900 scale-110' : 'border-slate-200'
                  }`}
                  style={{ backgroundColor: c.value }}
                />
              ))}
            </div>
          </div>

          <label className="block text-xs font-semibold text-slate-700">
            Stroke Size ({strokeWidth} px)
            <input
              type="range"
              min={1}
              max={16}
              value={strokeWidth}
              onChange={(e) => setStrokeWidth(Number(e.target.value))}
              className="w-full mt-1.5 accent-red-600"
            />
          </label>
        </div>

        {/* Page Setup */}
        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Paper</label>
            <select
              value={paperSize}
              onChange={(e) => setPaperSize(e.target.value as PaperSize)}
              className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
            >
              <option value="Letter">Letter</option>
              <option value="A4">A4</option>
              <option value="Legal">Legal</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Layout</label>
            <select
              value={orientation}
              onChange={(e) => setOrientation(e.target.value as PageOrientation)}
              className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
            >
              <option value="portrait">Portrait</option>
              <option value="landscape">Landscape</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Style</label>
            <select
              value={pattern}
              onChange={(e) => setPattern(e.target.value as PaperPattern)}
              className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
            >
              <option value="blank">Blank</option>
              <option value="lined">Lined</option>
              <option value="dots">Dotted</option>
              <option value="grid">Grid</option>
            </select>
          </div>
        </div>

        {/* Multi-page Controls */}
        <div className="pt-2 border-t border-slate-100 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700 tabular-nums">
              Pages ({pages.length})
            </span>
            <button
              type="button"
              onClick={() => {
                persistCurrentPage();
                const newIdx = pages.length;
                setPages((prev) => [
                  ...prev,
                  { id: `sketch-${crypto.randomUUID().slice(0, 6)}`, dataUrl: null },
                ]);
                setActivePageIdx(newIdx);
              }}
              className="flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Page</span>
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {pages.map((p, idx) => (
              <div key={p.id} className="flex items-center">
                <button
                  type="button"
                  onClick={() => {
                    persistCurrentPage();
                    setActivePageIdx(idx);
                  }}
                  className={`px-2.5 py-1 text-xs font-mono font-semibold rounded-md border cursor-pointer tabular-nums ${
                    idx === activePageIdx
                      ? 'border-red-600 bg-red-50 text-red-700'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {String(idx + 1).padStart(2, '0')}
                </button>
                {pages.length > 1 && idx === activePageIdx && (
                  <button
                    type="button"
                    onClick={() => {
                      const nextPages = pages.filter((_, i) => i !== idx);
                      setPages(nextPages);
                      setActivePageIdx(Math.max(0, idx - 1));
                    }}
                    title="Delete current page"
                    className="ml-0.5 p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Export Abilities */}
        <div className="pt-3 border-t border-slate-100 space-y-2">
          <div className="text-xs font-semibold text-slate-700">Export Options</div>

          <button
            type="button"
            disabled={isExporting}
            onClick={() => handleExportPdf(false)}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>
              {isExporting
                ? 'Exporting…'
                : `Export ${pages.length > 1 ? `${pages.length}-Page ` : ''}PDF`}
            </span>
          </button>

          <button
            type="button"
            disabled={isExporting}
            onClick={() => handleExportPdf(true)}
            className="w-full flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
          >
            <FileEdit className="w-3.5 h-3.5" />
            <span>Open in Editor &amp; Sign</span>
          </button>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              disabled={isExporting}
              onClick={() => handleExportImages('image/png')}
              className="px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
            >
              Export PNG{pages.length > 1 ? ' (.zip)' : ''}
            </button>
            <button
              type="button"
              disabled={isExporting}
              onClick={() => handleExportImages('image/jpeg')}
              className="px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
            >
              Export JPG{pages.length > 1 ? ' (.zip)' : ''}
            </button>
          </div>
        </div>
      </div>

      {/* Right Interactive Drawing Canvas */}
      <div className="lg:col-span-8 bg-[#EAECEF] border border-slate-200 rounded-xl p-5 flex flex-col items-center">
        <div className="w-full flex flex-wrap items-center justify-between gap-3 mb-4">
          <span className="text-xs font-medium text-slate-600 tabular-nums">
            Page {activePageIdx + 1} of {pages.length} · {paperSize} {orientation}
          </span>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={undoCount === 0}
              onClick={handleUndo}
              title="Undo stroke"
              className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-40 rounded-md cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span>Undo</span>
            </button>
            <button
              type="button"
              disabled={redoCount === 0}
              onClick={handleRedo}
              title="Redo stroke"
              className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-40 rounded-md cursor-pointer"
            >
              <Redo2 className="w-3.5 h-3.5" />
              <span>Redo</span>
            </button>
            <button
              type="button"
              onClick={handleClearPage}
              className="px-2.5 py-1.5 text-xs font-medium text-red-600 bg-white border border-slate-200 hover:bg-red-50 rounded-md cursor-pointer"
            >
              Clear Page
            </button>
          </div>
        </div>

        <div className="w-full overflow-auto flex justify-center">
          <div
            style={{ width: displayW, height: displayH }}
            className="relative bg-white shadow-sm border border-slate-300/80 shrink-0 select-none"
          >
            <canvas
              ref={bgCanvasRef}
              style={{ width: displayW, height: displayH }}
              className="absolute inset-0 block pointer-events-none"
            />
            <canvas
              ref={inkCanvasRef}
              style={{ width: displayW, height: displayH }}
              className="absolute inset-0 block pointer-events-none"
            />
            <canvas
              ref={previewCanvasRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              style={{ width: displayW, height: displayH }}
              className="relative block touch-none cursor-crosshair"
            />
          </div>
        </div>
      </div>
    </div>
  );
};
