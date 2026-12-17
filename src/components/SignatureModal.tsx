import React, { useEffect, useRef, useState } from 'react';
import { Trash2, Upload, X } from 'lucide-react';
import type { SavedSignature } from '../types/pdf';

interface SignatureModalProps {
  isOpen: boolean;
  onClose: () => void;
  onInsertSignature: (dataUrl: string, label: string) => void;
  savedSignatures: SavedSignature[];
  onSaveSignature: (sig: SavedSignature) => void;
  onDeleteSavedSignature: (id: string) => void;
}

type SignatureTab = 'draw' | 'type' | 'upload' | 'saved';

const INK_COLORS = [
  { label: 'Ink Black', value: '#0F172A' },
  { label: 'Royal Navy', value: '#1D4ED8' },
  { label: 'Crimson', value: '#B91C1C' },
];

const SIGNATURE_FONTS = [
  { id: 'dancing', label: 'Fluid Script', family: '"Dancing Script", cursive' },
  { id: 'caveat', label: 'Casual Pen', family: '"Caveat", cursive' },
  { id: 'playfair', label: 'Editorial Serif', family: '"Playfair Display", serif', italic: true },
  { id: 'outfit', label: 'Clean Print', family: '"Outfit", sans-serif' },
];

function trimTransparentCanvas(source: HTMLCanvasElement): string {
  const ctx = source.getContext('2d');
  if (!ctx) return source.toDataURL('image/png');
  const { width, height } = source;
  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;

  let minX = width;
  let minY = height;
  let maxX = 0;
  let maxY = 0;
  let found = false;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const alpha = data[(y * width + x) * 4 + 3];
      if (alpha > 8) {
        found = true;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (!found) return source.toDataURL('image/png');

  const pad = 12;
  const cropX = Math.max(0, minX - pad);
  const cropY = Math.max(0, minY - pad);
  const cropW = Math.min(width - cropX, maxX - minX + pad * 2);
  const cropH = Math.min(height - cropY, maxY - minY + pad * 2);

  const out = document.createElement('canvas');
  out.width = cropW;
  out.height = cropH;
  const outCtx = out.getContext('2d');
  outCtx?.drawImage(source, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
  return out.toDataURL('image/png');
}

export const SignatureModal: React.FC<SignatureModalProps> = ({
  isOpen,
  onClose,
  onInsertSignature,
  savedSignatures,
  onSaveSignature,
  onDeleteSavedSignature,
}) => {
  const [tab, setTab] = useState<SignatureTab>('draw');
  const [inkColor, setInkColor] = useState('#0F172A');
  const [strokeWidth, setStrokeWidth] = useState(3);
  const [hasDrawn, setHasDrawn] = useState(false);

  // Type signature state
  const [typedName, setTypedName] = useState('Alex Mercer');
  const [selectedFontId, setSelectedFontId] = useState('dancing');

  // Upload signature state
  const [uploadedUrl, setUploadedUrl] = useState<string | null>(null);
  const [stripWhiteBg, setStripWhiteBg] = useState(true);
  const [processedUploadUrl, setProcessedUploadUrl] = useState<string | null>(null);
  const [saveForReuse, setSaveForReuse] = useState(true);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (tab === 'draw' && canvasRef.current) {
      const canvas = canvasRef.current;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      if (rect.width > 0) {
        canvas.width = rect.width * dpr;
        canvas.height = rect.height * dpr;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }
      }
    }
  }, [isOpen, tab]);

  // Process uploaded image with optional white background removal
  useEffect(() => {
    if (!uploadedUrl) {
      setProcessedUploadUrl(null);
      return;
    }
    if (!stripWhiteBg) {
      setProcessedUploadUrl(uploadedUrl);
      return;
    }
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const ctx = c.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0);
      const imgData = ctx.getImageData(0, 0, c.width, c.height);
      const d = imgData.data;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i];
        const g = d[i + 1];
        const b = d[i + 2];
        if (r > 215 && g > 215 && b > 215) {
          d[i + 3] = 0;
        }
      }
      ctx.putImageData(imgData, 0, 0);
      setProcessedUploadUrl(trimTransparentCanvas(c));
    };
    img.src = uploadedUrl;
  }, [uploadedUrl, stripWhiteBg]);

  if (!isOpen) return null;

  const getPointerPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    isDrawingRef.current = true;
    const pos = getPointerPos(e);
    lastPointRef.current = pos;

    const ctx = e.currentTarget.getContext('2d');
    if (ctx) {
      ctx.fillStyle = inkColor;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, strokeWidth / 2, 0, Math.PI * 2);
      ctx.fill();
      setHasDrawn(true);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !lastPointRef.current) return;
    const ctx = e.currentTarget.getContext('2d');
    if (!ctx) return;

    const pos = getPointerPos(e);
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = strokeWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(lastPointRef.current.x, lastPointRef.current.y);
    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();

    lastPointRef.current = pos;
    setHasDrawn(true);
  };

  const handlePointerUp = () => {
    isDrawingRef.current = false;
    lastPointRef.current = null;
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawn(false);
  };

  const renderTypedSignatureDataUrl = (): string => {
    const c = document.createElement('canvas');
    c.width = 900;
    c.height = 280;
    const ctx = c.getContext('2d');
    if (!ctx) return '';

    const fontChoice = SIGNATURE_FONTS.find((f) => f.id === selectedFontId) || SIGNATURE_FONTS[0];
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.fillStyle = inkColor;
    ctx.font = `${fontChoice.italic ? 'italic ' : ''}600 108px ${fontChoice.family}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillText(typedName.trim() || 'Signature', c.width / 2, c.height / 2);

    return trimTransparentCanvas(c);
  };

  const handleConfirm = () => {
    let dataUrl = '';
    let label = 'Signature';

    if (tab === 'draw') {
      if (!canvasRef.current || !hasDrawn) return;
      dataUrl = trimTransparentCanvas(canvasRef.current);
      label = 'Drawn Signature';
    } else if (tab === 'type') {
      if (!typedName.trim()) return;
      dataUrl = renderTypedSignatureDataUrl();
      label = typedName.trim();
    } else if (tab === 'upload') {
      if (!processedUploadUrl) return;
      dataUrl = processedUploadUrl;
      label = 'Uploaded Signature';
    }

    if (!dataUrl) return;

    if (saveForReuse) {
      onSaveSignature({
        id: `sig-${crypto.randomUUID().slice(0, 8)}`,
        label,
        dataUrl,
        createdAt: Date.now(),
      });
    }

    onInsertSignature(dataUrl, label);
    onClose();
  };

  const handleUploadFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setUploadedUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sig-modal-title"
    >
      <div className="w-full max-w-xl bg-white rounded-xl border border-slate-200 shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <h2 id="sig-modal-title" className="font-display text-lg font-semibold text-slate-900">
            Create or Select Signature
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close signature studio"
            className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Segmented tabs */}
        <div className="px-5 pt-4">
          <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'draw', label: 'Draw' },
                { id: 'type', label: 'Type' },
                { id: 'upload', label: 'Upload' },
                { id: 'saved', label: `Saved (${savedSignatures.length})` },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  tab === t.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="p-5 space-y-4">
          {/* Ink color + controls for Draw/Type */}
          {(tab === 'draw' || tab === 'type') && (
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-slate-500">Ink Color</span>
                <div className="flex items-center gap-1.5">
                  {INK_COLORS.map((c) => (
                    <button
                      key={c.value}
                      type="button"
                      onClick={() => setInkColor(c.value)}
                      aria-label={c.label}
                      className={`w-7 h-7 rounded-full border-2 transition-transform cursor-pointer ${
                        inkColor === c.value ? 'border-slate-900 scale-110' : 'border-slate-200'
                      }`}
                      style={{ backgroundColor: c.value }}
                    />
                  ))}
                </div>
              </div>

              {tab === 'draw' && (
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-500">
                    Stroke
                    <input
                      type="range"
                      min={1.5}
                      max={6}
                      step={0.5}
                      value={strokeWidth}
                      onChange={(e) => setStrokeWidth(Number(e.target.value))}
                      className="w-20 accent-red-600"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={clearCanvas}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              )}
            </div>
          )}

          {tab === 'draw' && (
            <div className="relative border border-slate-300 rounded-lg bg-[#FAFAFB] overflow-hidden">
              <canvas
                ref={canvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="w-full h-48 touch-none cursor-crosshair block"
              />
              {!hasDrawn && (
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-slate-400">
                  <span className="text-sm font-medium">Sign here with mouse, trackpad, or touch</span>
                  <span className="mt-8 w-64 border-b border-dashed border-slate-300" />
                </div>
              )}
            </div>
          )}

          {tab === 'type' && (
            <div className="space-y-3">
              <input
                type="text"
                value={typedName}
                onChange={(e) => setTypedName(e.target.value)}
                placeholder="Type your full name"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-600"
              />
              <div className="grid grid-cols-2 gap-2.5">
                {SIGNATURE_FONTS.map((f) => {
                  const selected = selectedFontId === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setSelectedFontId(f.id)}
                      className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                        selected
                          ? 'border-red-600 bg-red-50/40'
                          : 'border-slate-200 hover:border-slate-300 bg-white'
                      }`}
                    >
                      <div
                        className="text-2xl truncate py-1"
                        style={{
                          fontFamily: f.family,
                          fontStyle: f.italic ? 'italic' : 'normal',
                          color: inkColor,
                        }}
                      >
                        {typedName || 'Alex Mercer'}
                      </div>
                      <div className="text-[11px] font-medium text-slate-500 mt-1">{f.label}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'upload' && (
            <div className="space-y-3">
              <label className="flex flex-col items-center justify-center gap-2 border border-dashed border-slate-300 rounded-lg p-6 bg-slate-50 hover:bg-slate-100/70 transition-colors cursor-pointer">
                <Upload className="w-5 h-5 text-slate-500" />
                <span className="text-sm font-medium text-slate-700">
                  Choose signature image (PNG or JPG)
                </span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleUploadFile}
                  className="hidden"
                />
              </label>

              {processedUploadUrl && (
                <div className="space-y-2.5">
                  <div className="p-4 border border-slate-200 rounded-lg bg-[repeating-conic-gradient(#f1f5f9_0%_25%,#ffffff_0%_50%)] bg-[length:16px_16px] flex items-center justify-center">
                    <img
                      src={processedUploadUrl}
                      alt="Uploaded signature preview"
                      className="max-h-28 object-contain"
                    />
                  </div>
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={stripWhiteBg}
                      onChange={(e) => setStripWhiteBg(e.target.checked)}
                      className="rounded border-slate-300 accent-red-600"
                    />
                    Make white paper background transparent
                  </label>
                </div>
              )}
            </div>
          )}

          {tab === 'saved' && (
            <div className="space-y-2.5 max-h-64 overflow-y-auto studio-scroll">
              {savedSignatures.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-500">
                  No saved signatures yet. Draw, type, or upload a signature and keep it saved locally in your browser.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {savedSignatures.map((sig) => (
                    <div
                      key={sig.id}
                      className="group border border-slate-200 rounded-lg p-3 bg-white hover:border-slate-400 transition-colors flex flex-col justify-between gap-2"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onInsertSignature(sig.dataUrl, sig.label);
                          onClose();
                        }}
                        className="w-full h-20 flex items-center justify-center cursor-pointer"
                      >
                        <img
                          src={sig.dataUrl}
                          alt={sig.label}
                          className="max-h-16 max-w-full object-contain"
                        />
                      </button>
                      <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                        <span className="text-xs font-medium text-slate-600 truncate">
                          {sig.label}
                        </span>
                        <button
                          type="button"
                          onClick={() => onDeleteSavedSignature(sig.id)}
                          aria-label={`Delete ${sig.label}`}
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab !== 'saved' && (
            <div className="flex items-center justify-between pt-2 border-t border-slate-100">
              <label className="flex items-center gap-2 text-xs font-medium text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={saveForReuse}
                  onChange={(e) => setSaveForReuse(e.target.checked)}
                  className="rounded border-slate-300 accent-red-600"
                />
                Save signature to this browser for reuse
              </label>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirm}
                  disabled={
                    (tab === 'draw' && !hasDrawn) ||
                    (tab === 'type' && !typedName.trim()) ||
                    (tab === 'upload' && !processedUploadUrl)
                  }
                  className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-40 rounded-lg transition-colors cursor-pointer"
                >
                  Place Signature
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
