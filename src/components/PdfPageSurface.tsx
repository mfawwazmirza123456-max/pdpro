import React, { useEffect, useRef, useState } from 'react';
import type * as pdfjsLib from 'pdfjs-dist';
import type {
  DrawPoint,
  EditorPage,
  EditorTool,
  PdfAnnotation,
  PdfFontChoice,
  ShapeKind,
} from '../types/pdf';
import { renderPageToCanvas } from '../utils/pdfEngine';
import type { StampSpec } from './StampModal';

interface PdfPageSurfaceProps {
  pdfJsDoc: pdfjsLib.PDFDocumentProxy;
  page: EditorPage;
  pageNumber: number;
  zoom: number;
  activeTool: EditorTool;
  annotations: PdfAnnotation[];
  selectedAnnotationId: string | null;
  activeColor: string;
  activeStrokeWidth: number;
  activeFontSize: number;
  activeFontFamily: PdfFontChoice;
  activeStampSpec: StampSpec;
  activeShapeKind: ShapeKind;
  onSelectAnnotation: (id: string | null) => void;
  onAddAnnotation: (ann: PdfAnnotation) => void;
  onUpdateAnnotation: (id: string, patch: Partial<PdfAnnotation>) => void;
  onPageVisible: (pageId: string) => void;
  onRequestImageUpload: (pageId: string, normX: number, normY: number) => void;
  onRequestSignatureModal: (pageId: string, normX: number, normY: number) => void;
}

export const PdfPageSurface: React.FC<PdfPageSurfaceProps> = ({
  pdfJsDoc,
  page,
  pageNumber,
  zoom,
  activeTool,
  annotations,
  selectedAnnotationId,
  activeColor,
  activeStrokeWidth,
  activeFontSize,
  activeFontFamily,
  activeStampSpec,
  activeShapeKind,
  onSelectAnnotation,
  onAddAnnotation,
  onUpdateAnnotation,
  onPageVisible,
  onRequestImageUpload,
  onRequestSignatureModal,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);

  // Live drawing state
  const [draftPoints, setDraftPoints] = useState<DrawPoint[] | null>(null);
  const [draftBox, setDraftBox] = useState<{
    startX: number;
    startY: number;
    curX: number;
    curY: number;
  } | null>(null);

  // Drag / Resize state for existing annotations
  const interactionRef = useRef<{
    mode: 'move' | 'resize';
    annId: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
  } | null>(null);

  const isRotatedSwap = page.rotation === 90 || page.rotation === 270;
  const baseW = isRotatedSwap ? page.heightPt : page.widthPt;
  const baseH = isRotatedSwap ? page.widthPt : page.heightPt;
  const displayW = Math.round(baseW * zoom);
  const displayH = Math.round(baseH * zoom);

  // Render PDF page onto canvas when doc, page, zoom, or rotation changes
  useEffect(() => {
    let cancelled = false;
    const canvas = canvasRef.current;
    if (!canvas) return;

    renderPageToCanvas(
      pdfJsDoc,
      page.sourcePageIndex,
      canvas,
      zoom,
      page.rotation,
      page.widthPt,
      page.heightPt,
    ).catch((err) => {
      if (!cancelled) console.error('Render page failed:', err);
    });

    return () => {
      cancelled = true;
    };
  }, [pdfJsDoc, page.sourcePageIndex, page.rotation, page.widthPt, page.heightPt, zoom]);

  // Track visible page in scroll container
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio > 0.45) {
            onPageVisible(page.id);
          }
        }
      },
      { threshold: [0.45, 0.7] },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [page.id, onPageVisible]);

  const getNormCoords = (clientX: number, clientY: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return { x: 0, y: 0 };
    const x = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    return { x, y };
  };

  const handleSurfacePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget && activeTool === 'select') {
      return;
    }

    const pos = getNormCoords(e.clientX, e.clientY);

    if (activeTool === 'select') {
      onSelectAnnotation(null);
      setEditingTextId(null);
      return;
    }

    if (activeTool === 'text') {
      const id = `ann-${crypto.randomUUID().slice(0, 8)}`;
      const defaultW = Math.min(0.36, 1 - pos.x);
      const defaultH = 0.055;
      onAddAnnotation({
        id,
        pageId: page.id,
        type: 'text',
        x: Math.min(pos.x, 0.85),
        y: Math.min(pos.y, 0.92),
        width: Math.max(0.18, defaultW),
        height: defaultH,
        text: 'Double-click to edit',
        fontSize: activeFontSize,
        color: activeColor,
        fontFamily: activeFontFamily,
        bold: false,
      });
      onSelectAnnotation(id);
      setEditingTextId(id);
      return;
    }

    if (activeTool === 'signature') {
      onRequestSignatureModal(page.id, pos.x, pos.y);
      return;
    }

    if (activeTool === 'image') {
      onRequestImageUpload(page.id, pos.x, pos.y);
      return;
    }

    if (activeTool === 'stamp') {
      const id = `ann-${crypto.randomUUID().slice(0, 8)}`;
      const stampW = 0.27;
      const stampH = activeStampSpec.subText ? 0.08 : 0.06;
      onAddAnnotation({
        id,
        pageId: page.id,
        type: 'stamp',
        x: Math.max(0.02, Math.min(1 - stampW, pos.x - stampW / 2)),
        y: Math.max(0.02, Math.min(1 - stampH, pos.y - stampH / 2)),
        width: stampW,
        height: stampH,
        text: activeStampSpec.text,
        subText: activeStampSpec.subText,
        color: activeStampSpec.color,
        variant: activeStampSpec.variant,
        rotation: activeStampSpec.rotation,
      });
      onSelectAnnotation(id);
      return;
    }

    if (activeTool === 'draw') {
      e.currentTarget.setPointerCapture(e.pointerId);
      setDraftPoints([pos]);
      return;
    }

    if (activeTool === 'highlight' || activeTool === 'redact' || activeTool === 'shape') {
      e.currentTarget.setPointerCapture(e.pointerId);
      setDraftBox({
        startX: pos.x,
        startY: pos.y,
        curX: pos.x,
        curY: pos.y,
      });
    }
  };

  const handleSurfacePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (interactionRef.current) {
      const inter = interactionRef.current;
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const dx = (e.clientX - inter.startClientX) / rect.width;
      const dy = (e.clientY - inter.startClientY) / rect.height;

      if (inter.mode === 'move') {
        const nextX = Math.max(0, Math.min(1 - inter.origW, inter.origX + dx));
        const nextY = Math.max(0, Math.min(1 - inter.origH, inter.origY + dy));
        onUpdateAnnotation(inter.annId, { x: nextX, y: nextY });
      } else if (inter.mode === 'resize') {
        const nextW = Math.max(0.03, Math.min(1 - inter.origX, inter.origW + dx));
        const nextH = Math.max(0.02, Math.min(1 - inter.origY, inter.origH + dy));
        onUpdateAnnotation(inter.annId, { width: nextW, height: nextH });
      }
      return;
    }

    if (draftPoints) {
      const pos = getNormCoords(e.clientX, e.clientY);
      setDraftPoints((prev) => (prev ? [...prev, pos] : [pos]));
    } else if (draftBox) {
      const pos = getNormCoords(e.clientX, e.clientY);
      setDraftBox((prev) => (prev ? { ...prev, curX: pos.x, curY: pos.y } : null));
    }
  };

  const handleSurfacePointerUp = () => {
    if (interactionRef.current) {
      interactionRef.current = null;
      return;
    }

    if (draftPoints && draftPoints.length >= 2) {
      onAddAnnotation({
        id: `ann-${crypto.randomUUID().slice(0, 8)}`,
        pageId: page.id,
        type: 'draw',
        points: draftPoints,
        color: activeColor,
        strokeWidth: activeStrokeWidth,
      });
    }
    setDraftPoints(null);

    if (draftBox) {
      const x = Math.min(draftBox.startX, draftBox.curX);
      const y = Math.min(draftBox.startY, draftBox.curY);
      const w = Math.abs(draftBox.curX - draftBox.startX);
      const h = Math.abs(draftBox.curY - draftBox.startY);
      if (activeTool === 'shape') {
        const isTiny = w < 0.015 && h < 0.015;
        const defaultW = activeShapeKind === 'check' ? 0.05 : 0.16;
        const defaultH = activeShapeKind === 'check' ? 0.042 : 0.1;
        const finalW = isTiny ? defaultW : Math.max(0.03, w);
        const finalH = isTiny ? defaultH : Math.max(0.025, h);
        const finalX = isTiny ? Math.max(0.02, Math.min(1 - finalW, x - finalW / 2)) : x;
        const finalY = isTiny ? Math.max(0.02, Math.min(1 - finalH, y - finalH / 2)) : y;
        const id = `ann-${crypto.randomUUID().slice(0, 8)}`;
        onAddAnnotation({
          id,
          pageId: page.id,
          type: 'shape',
          shape: activeShapeKind,
          x: finalX,
          y: finalY,
          width: finalW,
          height: finalH,
          color: activeColor,
          strokeWidth: activeStrokeWidth,
        });
        onSelectAnnotation(id);
      } else if (w > 0.012 && h > 0.008) {
        const isRedact = activeTool === 'redact';
        onAddAnnotation({
          id: `ann-${crypto.randomUUID().slice(0, 8)}`,
          pageId: page.id,
          type: isRedact ? 'redact' : 'highlight',
          x,
          y,
          width: w,
          height: h,
          color: isRedact ? '#0F172A' : '#FACC15',
          opacity: isRedact ? 1 : 0.36,
        });
      }
      setDraftBox(null);
    }
  };

  const startMove = (e: React.PointerEvent, ann: PdfAnnotation) => {
    if (ann.type === 'draw') return;
    if (editingTextId === ann.id) return;
    e.stopPropagation();
    onSelectAnnotation(ann.id);
    containerRef.current?.setPointerCapture(e.pointerId);
    interactionRef.current = {
      mode: 'move',
      annId: ann.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: ann.x,
      origY: ann.y,
      origW: ann.width,
      origH: ann.height,
    };
  };

  const startResize = (e: React.PointerEvent, ann: PdfAnnotation) => {
    if (ann.type === 'draw') return;
    e.stopPropagation();
    containerRef.current?.setPointerCapture(e.pointerId);
    interactionRef.current = {
      mode: 'resize',
      annId: ann.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: ann.x,
      origY: ann.y,
      origW: ann.width,
      origH: ann.height,
    };
  };

  const cursorClass =
    activeTool === 'select'
      ? 'cursor-default'
      : activeTool === 'text'
        ? 'cursor-text'
        : 'cursor-crosshair';

  return (
    <div id={`editor-page-${page.id}`} className="flex flex-col items-center gap-2">
      <div
        ref={containerRef}
        onPointerDown={handleSurfacePointerDown}
        onPointerMove={handleSurfacePointerMove}
        onPointerUp={handleSurfacePointerUp}
        onPointerCancel={handleSurfacePointerUp}
        style={{ width: displayW, height: displayH }}
        className={`relative bg-white shadow-[0_2px_12px_rgba(15,23,42,0.08)] border border-slate-300/80 select-none overflow-hidden ${cursorClass}`}
      >
        <canvas ref={canvasRef} className="block pointer-events-none" />

        {/* Freehand SVG layer */}
        <svg
          viewBox="0 0 1000 1000"
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full pointer-events-none"
        >
          {annotations
            .filter((a): a is Extract<PdfAnnotation, { type: 'draw' }> => a.type === 'draw')
            .map((stroke) => {
              const pts = stroke.points
                .map((p) => `${(p.x * 1000).toFixed(1)},${(p.y * 1000).toFixed(1)}`)
                .join(' ');
              const isSel = selectedAnnotationId === stroke.id;
              return (
                <polyline
                  key={stroke.id}
                  points={pts}
                  fill="none"
                  stroke={stroke.color}
                  strokeWidth={(stroke.strokeWidth * 1000) / baseW}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  opacity={isSel ? 0.75 : 1}
                  className="pointer-events-auto cursor-pointer"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectAnnotation(stroke.id);
                  }}
                />
              );
            })}

          {draftPoints && draftPoints.length >= 2 && (
            <polyline
              points={draftPoints
                .map((p) => `${(p.x * 1000).toFixed(1)},${(p.y * 1000).toFixed(1)}`)
                .join(' ')}
              fill="none"
              stroke={activeColor}
              strokeWidth={(activeStrokeWidth * 1000) / baseW}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
        </svg>

        {/* Box & Item Annotations */}
        {annotations
          .filter((a) => a.type !== 'draw')
          .map((ann) => {
            const isSelected = selectedAnnotationId === ann.id;
            const style: React.CSSProperties = {
              left: `${ann.x * 100}%`,
              top: `${ann.y * 100}%`,
              width: `${ann.width * 100}%`,
              height: `${ann.height * 100}%`,
            };

            return (
              <div
                key={ann.id}
                style={style}
                onPointerDown={(e) => startMove(e, ann)}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  if (ann.type === 'text') setEditingTextId(ann.id);
                }}
                className={`absolute group ${
                  isSelected
                    ? 'ring-2 ring-red-600 ring-offset-1 z-20'
                    : 'hover:ring-1 hover:ring-slate-400 z-10'
                } ${editingTextId === ann.id ? 'cursor-text' : 'cursor-move'}`}
              >
                {(ann.type === 'highlight' || ann.type === 'redact') && (
                  <div
                    className="w-full h-full"
                    style={{
                      backgroundColor: ann.color,
                      opacity: ann.type === 'redact' ? 1 : ann.opacity,
                    }}
                  />
                )}

                {ann.type === 'text' && (
                  editingTextId === ann.id ? (
                    <textarea
                      autoFocus
                      value={ann.text}
                      onChange={(e) => onUpdateAnnotation(ann.id, { text: e.target.value })}
                      onBlur={() => setEditingTextId(null)}
                      onPointerDown={(e) => e.stopPropagation()}
                      style={{
                        fontSize: `${ann.fontSize * zoom}px`,
                        color: ann.color,
                        fontWeight: ann.bold ? 700 : 400,
                        fontFamily:
                          ann.fontFamily === 'TimesRoman'
                            ? 'Georgia, serif'
                            : ann.fontFamily === 'Courier'
                              ? 'var(--font-mono)'
                              : 'Helvetica, Arial, sans-serif',
                        lineHeight: 1.25,
                      }}
                      className="w-full h-full bg-white/85 resize-none outline-none p-0.5 border border-red-400 rounded-xs"
                    />
                  ) : (
                    <div
                      style={{
                        fontSize: `${ann.fontSize * zoom}px`,
                        color: ann.color,
                        fontWeight: ann.bold ? 700 : 400,
                        fontFamily:
                          ann.fontFamily === 'TimesRoman'
                            ? 'Georgia, serif'
                            : ann.fontFamily === 'Courier'
                              ? 'var(--font-mono)'
                              : 'Helvetica, Arial, sans-serif',
                        lineHeight: 1.25,
                      }}
                      className="w-full h-full whitespace-pre-wrap break-words overflow-hidden p-0.5"
                    >
                      {ann.text}
                    </div>
                  )
                )}

                {(ann.type === 'signature' || ann.type === 'image') && (
                  <img
                    src={ann.dataUrl}
                    alt={ann.type === 'signature' ? 'Signature' : 'Inserted image'}
                    draggable={false}
                    className="w-full h-full object-contain pointer-events-none"
                  />
                )}

                {ann.type === 'stamp' && (
                  <div
                    className="w-full h-full flex flex-col items-center justify-center font-bold tracking-wider uppercase rounded-xs pointer-events-none px-1.5 text-center"
                    style={{
                      transform: `rotate(${ann.rotation || 0}deg)`,
                      color: ann.variant === 'solid' ? '#FFFFFF' : ann.color,
                      borderColor: ann.color,
                      borderStyle: ann.variant === 'dashed' ? 'dashed' : 'solid',
                      borderWidth: ann.variant === 'double' ? '2.5px' : '2px',
                      boxShadow:
                        ann.variant === 'double'
                          ? `inset 0 0 0 2px #ffffff, inset 0 0 0 3.2px ${ann.color}`
                          : 'none',
                      backgroundColor: ann.variant === 'solid' ? ann.color : `${ann.color}12`,
                    }}
                  >
                    <span
                      style={{
                        fontSize: `${Math.max(
                          8,
                          Math.min(
                            18 * zoom,
                            ann.height * displayH * (ann.subText ? 0.34 : 0.44),
                          ),
                        )}px`,
                        lineHeight: 1.1,
                      }}
                    >
                      {ann.text}
                    </span>
                    {ann.subText && (
                      <span
                        className="font-semibold tracking-widest mt-0.5 truncate max-w-full"
                        style={{
                          fontSize: `${Math.max(
                            6.5,
                            Math.min(10.5 * zoom, ann.height * displayH * 0.2),
                          )}px`,
                          opacity: ann.variant === 'solid' ? 0.92 : 0.85,
                        }}
                      >
                        {ann.subText}
                      </span>
                    )}
                  </div>
                )}

                {ann.type === 'shape' && (
                  <svg
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                    className="w-full h-full pointer-events-none overflow-visible"
                  >
                    {ann.shape === 'rect' && (
                      <rect
                        x="2"
                        y="2"
                        width="96"
                        height="96"
                        fill="none"
                        stroke={ann.color}
                        strokeWidth={Math.max(2, ann.strokeWidth * 1.4)}
                        vectorEffect="non-scaling-stroke"
                      />
                    )}
                    {ann.shape === 'circle' && (
                      <ellipse
                        cx="50"
                        cy="50"
                        rx="48"
                        ry="48"
                        fill="none"
                        stroke={ann.color}
                        strokeWidth={Math.max(2, ann.strokeWidth * 1.4)}
                        vectorEffect="non-scaling-stroke"
                      />
                    )}
                    {ann.shape === 'check' && (
                      <polyline
                        points="15,52 42,80 85,18"
                        fill="none"
                        stroke={ann.color}
                        strokeWidth={Math.max(3, ann.strokeWidth * 1.6)}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        vectorEffect="non-scaling-stroke"
                      />
                    )}
                  </svg>
                )}

                {isSelected && (
                  <div
                    onPointerDown={(e) => startResize(e, ann)}
                    title="Drag to resize"
                    className="absolute -right-1.5 -bottom-1.5 w-3.5 h-3.5 bg-white border-2 border-red-600 rounded-xs cursor-nwse-resize"
                  />
                )}
              </div>
            );
          })}

        {/* Draft Highlight / Redact / Shape Rectangle */}
        {draftBox && (
          <div
            style={{
              left: `${Math.min(draftBox.startX, draftBox.curX) * 100}%`,
              top: `${Math.min(draftBox.startY, draftBox.curY) * 100}%`,
              width: `${Math.abs(draftBox.curX - draftBox.startX) * 100}%`,
              height: `${Math.abs(draftBox.curY - draftBox.startY) * 100}%`,
              backgroundColor:
                activeTool === 'shape'
                  ? 'transparent'
                  : activeTool === 'redact'
                    ? '#0F172A'
                    : '#FACC15',
              opacity: activeTool === 'redact' ? 0.85 : activeTool === 'shape' ? 1 : 0.4,
              border: activeTool === 'shape' ? `2px dashed ${activeColor}` : undefined,
            }}
            className="absolute pointer-events-none"
          />
        )}
      </div>

      <div className="text-xs font-medium text-slate-500 tabular-nums">
        Page {pageNumber} · {Math.round(baseW)} × {Math.round(baseH)} pt
      </div>
    </div>
  );
};
