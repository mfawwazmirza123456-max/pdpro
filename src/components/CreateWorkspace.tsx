import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Download, FileEdit, ImagePlus, Trash2 } from 'lucide-react';
import type { PageOrientation, PaperSize } from '../types/pdf';
import {
  convertPdfToImagesZip,
  createDocumentPdf,
  destroyPdfJsDocument,
  downloadBytes,
  formatBytes,
  imagesToPdf,
  loadPdfJsDocument,
  renderPageToDataUrl,
} from '../utils/pdfEngine';
import { DrawCanvasBuilder } from './DrawCanvasBuilder';

interface CreateWorkspaceProps {
  onOpenGeneratedInEditor: (bytes: Uint8Array, name: string) => void;
}

interface ImageItem {
  id: string;
  name: string;
  size: number;
  dataUrl: string;
  width: number;
  height: number;
}

const DEFAULT_BODY = `# Executive Overview
Use this document builder to compose clean, publication-ready PDFs directly in your browser without watermarks or subscriptions.

## Key Capabilities
- Format headings using # or ## at the start of a line
- Add clean bullet points using - or *
- Switch between Sans, Editorial Serif, and Technical Mono typefaces
- Open the generated PDF directly in the Editor to place signatures or stamps

## Next Steps
Click Download PDF to save immediately, or choose Open in Editor & Sign to annotate and sign.`;

export const CreateWorkspace: React.FC<CreateWorkspaceProps> = ({ onOpenGeneratedInEditor }) => {
  const [subMode, setSubMode] = useState<'document' | 'draw' | 'images'>('document');

  // Rich document composer state
  const [title, setTitle] = useState('Project Proposal & Scope');
  const [subtitle, setSubtitle] = useState('December 2026');
  const [author, setAuthor] = useState('Prepared with PDFPro');
  const [body, setBody] = useState(DEFAULT_BODY);
  const [paperSize, setPaperSize] = useState<PaperSize>('Letter');
  const [orientation, setOrientation] = useState<PageOrientation>('portrait');
  const [fontTheme, setFontTheme] = useState<'sans' | 'serif' | 'mono'>('sans');
  const [includePageNumbers, setIncludePageNumbers] = useState(true);

  // Images to PDF state
  const [images, setImages] = useState<ImageItem[]>([]);
  const [imgPaperSize, setImgPaperSize] = useState<PaperSize>('A4');
  const [fitMode, setFitMode] = useState<'margin' | 'full' | 'original'>('margin');

  const [isBuilding, setIsBuilding] = useState(false);

  const handleGenerateDocument = async (openInEditor: boolean) => {
    setIsBuilding(true);
    try {
      const bytes = await createDocumentPdf({
        title,
        subtitle,
        author,
        body,
        paperSize,
        orientation,
        fontTheme,
        includePageNumbers,
      });
      const safeName =
        (title.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'document') + '.pdf';
      if (openInEditor) {
        onOpenGeneratedInEditor(bytes, safeName);
      } else {
        downloadBytes(bytes, safeName);
      }
    } finally {
      setIsBuilding(false);
    }
  };

  const handleExportDocumentAsImages = async (format: 'image/png' | 'image/jpeg') => {
    setIsBuilding(true);
    try {
      const pdfBytes = await createDocumentPdf({
        title,
        subtitle,
        author,
        body,
        paperSize,
        orientation,
        fontTheme,
        includePageNumbers,
      });
      const base = title.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'document';
      const ext = format === 'image/png' ? 'png' : 'jpg';
      const proxy = await loadPdfJsDocument(pdfBytes);
      const numPages = proxy.numPages;

      if (numPages === 1) {
        const { dataUrl } = await renderPageToDataUrl(proxy, 1, 2, format, 0.94);
        destroyPdfJsDocument(proxy);
        const res = await fetch(dataUrl);
        downloadBytes(new Uint8Array(await res.arrayBuffer()), `${base}.${ext}`, format);
      } else {
        destroyPdfJsDocument(proxy);
        const zipBlob = await convertPdfToImagesZip(pdfBytes, `${base}.pdf`, 2, format);
        downloadBytes(zipBlob, `${base}_${ext}s.zip`, 'application/zip');
      }
    } finally {
      setIsBuilding(false);
    }
  };

  const handleExportMarkdown = () => {
    const base = title.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'document';
    const md = [
      title.trim() ? `# ${title.trim()}` : '',
      [subtitle.trim(), author.trim()].filter(Boolean).join(' · '),
      body,
    ]
      .filter(Boolean)
      .join('\n\n');
    downloadBytes(new TextEncoder().encode(md), `${base}.md`, 'text/markdown');
  };

  const handleAddImages = async (files: FileList | null) => {
    if (!files) return;
    const next: ImageItem[] = [];
    for (const file of Array.from(files)) {
      if (!file.type.startsWith('image/')) continue;
      const dataUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
        reader.readAsDataURL(file);
      });
      if (!dataUrl) continue;
      const dims = await new Promise<{ width: number; height: number }>((resolve) => {
        const im = new Image();
        im.onload = () => resolve({ width: im.naturalWidth, height: im.naturalHeight });
        im.onerror = () => resolve({ width: 0, height: 0 });
        im.src = dataUrl;
      });
      next.push({
        id: `img-${crypto.randomUUID().slice(0, 8)}`,
        name: file.name,
        size: file.size,
        dataUrl,
        width: dims.width,
        height: dims.height,
      });
    }
    setImages((prev) => [...prev, ...next]);
  };

  const handleCompileImages = async (openInEditor: boolean) => {
    if (images.length === 0) return;
    setIsBuilding(true);
    try {
      const bytes = await imagesToPdf(
        images.map((i) => ({ dataUrl: i.dataUrl, name: i.name })),
        imgPaperSize,
        fitMode,
      );
      if (openInEditor) {
        onOpenGeneratedInEditor(bytes, 'compiled-images.pdf');
      } else {
        downloadBytes(bytes, 'compiled-images.pdf');
      }
    } finally {
      setIsBuilding(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Create PDF</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Compose a structured document, draw freehand sketches, or compile images into a
            multi-page PDF and export in your preferred format.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          <button
            type="button"
            onClick={() => setSubMode('document')}
            className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              subMode === 'document'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Document Composer
          </button>
          <button
            type="button"
            onClick={() => setSubMode('draw')}
            className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              subMode === 'draw'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Draw &amp; Sketch
          </button>
          <button
            type="button"
            onClick={() => setSubMode('images')}
            className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              subMode === 'images'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Images to PDF
          </button>
        </div>
      </div>

      {subMode === 'draw' ? (
        <DrawCanvasBuilder onOpenGeneratedInEditor={onOpenGeneratedInEditor} />
      ) : subMode === 'document' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Form Controls */}
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Document Title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Enter document title"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-red-600"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Subtitle / Date
                </label>
                <input
                  type="text"
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-red-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Author</label>
                <input
                  type="text"
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-red-600"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-slate-700">Body Content</label>
                <span className="text-[11px] text-slate-500">
                  Supports # Heading, ## Subheading, - Bullet
                </span>
              </div>
              <textarea
                rows={11}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-red-600 font-sans leading-relaxed"
              />
            </div>

            <div className="grid grid-cols-3 gap-3 pt-1">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Paper Size
                </label>
                <select
                  value={paperSize}
                  onChange={(e) => setPaperSize(e.target.value as PaperSize)}
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Letter">US Letter</option>
                  <option value="A4">A4</option>
                  <option value="Legal">US Legal</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Orientation
                </label>
                <select
                  value={orientation}
                  onChange={(e) => setOrientation(e.target.value as PageOrientation)}
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="portrait">Portrait</option>
                  <option value="landscape">Landscape</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Typography
                </label>
                <select
                  value={fontTheme}
                  onChange={(e) => setFontTheme(e.target.value as 'sans' | 'serif' | 'mono')}
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="sans">Modern Sans</option>
                  <option value="serif">Editorial Serif</option>
                  <option value="mono">Technical Mono</option>
                </select>
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={includePageNumbers}
                onChange={(e) => setIncludePageNumbers(e.target.checked)}
                className="rounded border-slate-300 accent-red-600"
              />
              Include centered footer page numbers
            </label>

            <div className="space-y-2.5 pt-3 border-t border-slate-100">
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={isBuilding}
                  onClick={() => handleGenerateDocument(false)}
                  className="flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isBuilding ? 'Building…' : 'Download PDF'}</span>
                </button>

                <button
                  type="button"
                  disabled={isBuilding}
                  onClick={() => handleGenerateDocument(true)}
                  className="flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
                >
                  <FileEdit className="w-3.5 h-3.5" />
                  <span>Open in Editor &amp; Sign</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-slate-500 font-medium mr-1">More Exports:</span>
                <button
                  type="button"
                  disabled={isBuilding}
                  onClick={() => handleExportDocumentAsImages('image/png')}
                  className="px-3 py-1.5 font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer"
                >
                  PNG
                </button>
                <button
                  type="button"
                  disabled={isBuilding}
                  onClick={() => handleExportDocumentAsImages('image/jpeg')}
                  className="px-3 py-1.5 font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer"
                >
                  JPEG
                </button>
                <button
                  type="button"
                  onClick={handleExportMarkdown}
                  className="px-3 py-1.5 font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer"
                >
                  Markdown (.md)
                </button>
              </div>
            </div>
          </div>

          {/* Live Sheet Preview */}
          <div className="lg:col-span-6 bg-[#EAECEF] border border-slate-200 rounded-xl p-6 flex flex-col items-center">
            <div className="w-full flex items-center justify-between text-xs text-slate-500 mb-4 tabular-nums">
              <span>Live Page Preview</span>
              <span>
                {paperSize} · {orientation}
              </span>
            </div>

            <div
              className={`w-full bg-white shadow-sm border border-slate-300/80 p-8 sm:p-10 min-h-[540px] flex flex-col justify-between ${
                orientation === 'landscape' ? 'max-w-xl' : 'max-w-md'
              }`}
              style={{
                fontFamily:
                  fontTheme === 'serif'
                    ? 'Georgia, serif'
                    : fontTheme === 'mono'
                      ? 'var(--font-mono)'
                      : 'Helvetica, Arial, sans-serif',
              }}
            >
              <div className="space-y-4">
                {(title.trim() || subtitle.trim() || author.trim()) && (
                  <div className="pb-3 border-b border-slate-200">
                    {title.trim() && (
                      <h2 className="text-xl font-bold text-slate-900 leading-tight">{title}</h2>
                    )}
                    {(subtitle.trim() || author.trim()) && (
                      <div className="text-xs text-slate-500 mt-1">
                        {[subtitle.trim(), author.trim()].filter(Boolean).join(' · ')}
                      </div>
                    )}
                  </div>
                )}

                <div className="space-y-2 text-[12px] leading-relaxed text-slate-700">
                  {body.split('\n').map((line, idx) => {
                    const t = line.trim();
                    if (!t) return <div key={idx} className="h-2" />;
                    if (t.startsWith('## ')) {
                      return (
                        <h4 key={idx} className="text-[13.5px] font-bold text-slate-900 pt-2">
                          {t.slice(3)}
                        </h4>
                      );
                    }
                    if (t.startsWith('# ')) {
                      return (
                        <h3 key={idx} className="text-[15.5px] font-bold text-slate-900 pt-2">
                          {t.slice(2)}
                        </h3>
                      );
                    }
                    if (t.startsWith('- ') || t.startsWith('* ')) {
                      return (
                        <div key={idx} className="flex items-start gap-2 pl-1">
                          <span className="text-red-600 font-bold">•</span>
                          <span>{t.slice(2)}</span>
                        </div>
                      );
                    }
                    return <p key={idx}>{t}</p>;
                  })}
                </div>
              </div>

              {includePageNumbers && (
                <div className="pt-8 text-center text-[10px] text-slate-400 tabular-nums">
                  Page 1 of 1
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-100">
            <label className="flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer">
              <ImagePlus className="w-4 h-4" />
              <span>Add Images (PNG, JPG, WebP)</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                multiple
                onChange={(e) => handleAddImages(e.target.files)}
                className="hidden"
              />
            </label>

            <div className="flex flex-wrap items-center gap-3">
              <select
                value={imgPaperSize}
                onChange={(e) => setImgPaperSize(e.target.value as PaperSize)}
                className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="A4">A4 Page</option>
                <option value="Letter">US Letter</option>
                <option value="Legal">US Legal</option>
              </select>

              <select
                value={fitMode}
                onChange={(e) => setFitMode(e.target.value as 'margin' | 'full' | 'original')}
                className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="margin">Fit with Margins</option>
                <option value="full">Full Page Bleed</option>
                <option value="original">Match Image Size</option>
              </select>
            </div>
          </div>

          {images.length === 0 ? (
            <div className="py-14 text-center border border-dashed border-slate-300 rounded-xl bg-slate-50/70">
              <p className="text-sm font-medium text-slate-700">No images added yet</p>
              <p className="text-xs text-slate-500 mt-1">
                Select one or more photos or scans to combine them into a single multi-page PDF.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                {images.map((img, idx) => (
                  <div
                    key={img.id}
                    className="border border-slate-200 rounded-lg p-3 bg-white flex flex-col justify-between gap-3"
                  >
                    <div className="aspect-[4/3] bg-slate-100 rounded overflow-hidden flex items-center justify-center">
                      <img
                        src={img.dataUrl}
                        alt={img.name}
                        className="max-w-full max-h-full object-contain"
                      />
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-slate-800 truncate">
                        {img.name}
                      </div>
                      <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                        Page {idx + 1} · {img.width}×{img.height} · {formatBytes(img.size)}
                      </div>
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() =>
                            setImages((prev) => {
                              const copy = [...prev];
                              [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                              return copy;
                            })
                          }
                          className="p-1.5 text-slate-500 hover:text-slate-900 disabled:opacity-30 rounded hover:bg-slate-100 cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === images.length - 1}
                          onClick={() =>
                            setImages((prev) => {
                              const copy = [...prev];
                              [copy[idx], copy[idx + 1]] = [copy[idx + 1], copy[idx]];
                              return copy;
                            })
                          }
                          className="p-1.5 text-slate-500 hover:text-slate-900 disabled:opacity-30 rounded hover:bg-slate-100 cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => setImages((prev) => prev.filter((x) => x.id !== img.id))}
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  disabled={isBuilding}
                  onClick={() => handleCompileImages(false)}
                  className="flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>
                    {isBuilding ? 'Compiling…' : `Download ${images.length}-Page PDF`}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={isBuilding}
                  onClick={() => handleCompileImages(true)}
                  className="flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
                >
                  <FileEdit className="w-3.5 h-3.5" />
                  <span>Open in Editor &amp; Sign</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
