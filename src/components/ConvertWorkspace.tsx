import React, { useEffect, useState } from 'react';
import { Check, Copy, Download, FileText, Image, Upload } from 'lucide-react';
import type { LoadedPdfDocument } from '../types/pdf';
import {
  convertPdfToImagesZip,
  createDocumentPdf,
  destroyPdfJsDocument,
  downloadBytes,
  extractTextFromPdf,
  formatBytes,
  loadPdfJsDocument,
  renderPageToDataUrl,
} from '../utils/pdfEngine';

interface ConvertWorkspaceProps {
  activeDoc: LoadedPdfDocument | null;
  onOpenPdfFile: (file: File) => void;
  onOpenGeneratedInEditor: (bytes: Uint8Array, name: string) => void;
}

interface RenderedPagePreview {
  pageNumber: number;
  dataUrl: string;
  width: number;
  height: number;
}

export const ConvertWorkspace: React.FC<ConvertWorkspaceProps> = ({
  activeDoc,
  onOpenPdfFile,
  onOpenGeneratedInEditor,
}) => {
  const [direction, setDirection] = useState<'from-pdf' | 'to-pdf'>('from-pdf');
  const [outputMode, setOutputMode] = useState<'images' | 'text'>('images');

  // PDF -> Images state
  const [imgFormat, setImgFormat] = useState<'image/png' | 'image/jpeg'>('image/png');
  const [scale, setScale] = useState<number>(2);
  const [previews, setPreviews] = useState<RenderedPagePreview[]>([]);
  const [isRenderingImages, setIsRenderingImages] = useState(false);
  const [isZipping, setIsZipping] = useState(false);

  // PDF -> Text state
  const [extractedPages, setExtractedPages] = useState<Array<{ pageNumber: number; text: string }>>(
    [],
  );
  const [isExtractingText, setIsExtractingText] = useState(false);
  const [copiedText, setCopiedText] = useState(false);

  // Text / Markdown -> PDF state
  const [sourceFileName, setSourceFileName] = useState('converted-notes');
  const [sourceText, setSourceText] = useState(
    '# Meeting Notes\n\nPaste plain text or Markdown here, or upload a .txt / .md file to convert it into a crisp PDF document.\n\n- Zero formatting headaches\n- Instant local PDF generation',
  );
  const [isConvertingTextToPdf, setIsConvertingTextToPdf] = useState(false);

  // Render image previews whenever activeDoc / imgFormat / scale changes while in images mode
  useEffect(() => {
    let cancelled = false;
    if (!activeDoc || direction !== 'from-pdf' || outputMode !== 'images') return;

    setIsRenderingImages(true);
    loadPdfJsDocument(activeDoc.bytes, activeDoc.password)
      .then(async (doc) => {
        const list: RenderedPagePreview[] = [];
        for (let i = 1; i <= doc.numPages; i++) {
          if (cancelled) break;
          const rendered = await renderPageToDataUrl(doc, i, scale, imgFormat, 0.92);
          list.push({ pageNumber: i, ...rendered });
        }
        destroyPdfJsDocument(doc);
        if (!cancelled) setPreviews(list);
      })
      .finally(() => {
        if (!cancelled) setIsRenderingImages(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeDoc, direction, outputMode, imgFormat, scale]);

  // Extract text when in text mode
  useEffect(() => {
    let cancelled = false;
    if (!activeDoc || direction !== 'from-pdf' || outputMode !== 'text') return;

    setIsExtractingText(true);
    extractTextFromPdf(activeDoc.bytes, activeDoc.password)
      .then((res) => {
        if (!cancelled) setExtractedPages(res);
      })
      .finally(() => {
        if (!cancelled) setIsExtractingText(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeDoc, direction, outputMode]);

  const combinedText = extractedPages
    .map((p) => `--- Page ${p.pageNumber} ---\n${p.text}`)
    .join('\n\n');

  const handleDownloadAllImagesZip = async () => {
    if (!activeDoc) return;
    setIsZipping(true);
    try {
      const zipBlob = await convertPdfToImagesZip(
        activeDoc.bytes,
        activeDoc.name,
        scale,
        imgFormat,
        activeDoc.password,
      );
      const baseName = activeDoc.name.replace(/\.pdf$/i, '');
      downloadBytes(zipBlob, `${baseName}_images.zip`, 'application/zip');
    } finally {
      setIsZipping(false);
    }
  };

  const handleConvertTextToPdf = async (openInEditor: boolean) => {
    setIsConvertingTextToPdf(true);
    try {
      const bytes = await createDocumentPdf({
        title: sourceFileName.replace(/\.(txt|md)$/i, ''),
        subtitle: 'Converted with PDFPro',
        author: '',
        body: sourceText,
        paperSize: 'Letter',
        orientation: 'portrait',
        fontTheme: 'sans',
        includePageNumbers: true,
      });
      const outName = `${sourceFileName.replace(/\.(txt|md)$/i, '') || 'converted'}.pdf`;
      if (openInEditor) {
        onOpenGeneratedInEditor(bytes, outName);
      } else {
        downloadBytes(bytes, outName);
      }
    } finally {
      setIsConvertingTextToPdf(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Convert Documents</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Convert PDFs into high-DPI PNG/JPEG images or plain text, or turn text and Markdown
            into a PDF.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          <button
            type="button"
            onClick={() => setDirection('from-pdf')}
            className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              direction === 'from-pdf'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            From PDF
          </button>
          <button
            type="button"
            onClick={() => setDirection('to-pdf')}
            className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              direction === 'to-pdf'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Text / Markdown to PDF
          </button>
        </div>
      </div>

      {direction === 'from-pdf' ? (
        !activeDoc ? (
          <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-4">
            <div className="w-12 h-12 mx-auto rounded-lg bg-slate-100 flex items-center justify-center text-slate-600">
              <Upload className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900">
                Select a PDF to convert
              </h2>
              <p className="text-sm text-slate-500 mt-1">
                Choose a PDF file to export its pages as PNG, JPEG, or extracted text.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer transition-colors">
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
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
            {/* Control Strip */}
            <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-100">
              <div className="flex flex-wrap items-center gap-4">
                <div className="text-xs">
                  <div className="font-semibold text-slate-900">{activeDoc.name}</div>
                  <div className="text-slate-500 tabular-nums">
                    {activeDoc.pageCount} pages · {formatBytes(activeDoc.fileSize)}
                  </div>
                </div>

                <label className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-md cursor-pointer">
                  Change PDF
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

              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setOutputMode('images')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                    outputMode === 'images' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  <Image className="w-3.5 h-3.5" />
                  <span>PNG / JPEG</span>
                </button>
                <button
                  type="button"
                  onClick={() => setOutputMode('text')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                    outputMode === 'text' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Extract Text</span>
                </button>
              </div>
            </div>

            {outputMode === 'images' ? (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <select
                      value={imgFormat}
                      onChange={(e) =>
                        setImgFormat(e.target.value as 'image/png' | 'image/jpeg')
                      }
                      className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="image/png">PNG (Lossless)</option>
                      <option value="image/jpeg">JPEG (Compact)</option>
                    </select>

                    <select
                      value={scale}
                      onChange={(e) => setScale(Number(e.target.value))}
                      className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white"
                    >
                      <option value={1}>Standard (72 DPI)</option>
                      <option value={2}>High Resolution (144 DPI)</option>
                      <option value={3}>Print Grade (216 DPI)</option>
                    </select>
                  </div>

                  <button
                    type="button"
                    disabled={isZipping || isRenderingImages || previews.length === 0}
                    onClick={handleDownloadAllImagesZip}
                    className="flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>
                      {isZipping
                        ? 'Packaging ZIP…'
                        : `Download All ${previews.length} Images (.zip)`}
                    </span>
                  </button>
                </div>

                {isRenderingImages ? (
                  <div className="py-12 text-center text-sm text-slate-500">
                    Rendering PDF pages at {scale * 72} DPI…
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {previews.map((p) => {
                      const ext = imgFormat === 'image/png' ? 'png' : 'jpg';
                      const baseName = activeDoc.name.replace(/\.pdf$/i, '');
                      return (
                        <div
                          key={p.pageNumber}
                          className="border border-slate-200 rounded-lg p-3 bg-slate-50/50 flex flex-col gap-3"
                        >
                          <div className="aspect-[3/4] bg-white border border-slate-200 rounded overflow-hidden flex items-center justify-center">
                            <img
                              src={p.dataUrl}
                              alt={`Page ${p.pageNumber}`}
                              className="max-w-full max-h-full object-contain"
                            />
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <div className="text-xs text-slate-600 tabular-nums">
                              Page {p.pageNumber} · {p.width}×{p.height} px
                            </div>
                            <a
                              href={p.dataUrl}
                              download={`${baseName}_page_${p.pageNumber}.${ext}`}
                              className="px-2.5 py-1 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-md"
                            >
                              Save .{ext}
                            </a>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-slate-500 tabular-nums">
                    {isExtractingText
                      ? 'Extracting text…'
                      : `${combinedText.split(/\s+/).filter(Boolean).length} words · ${combinedText.length} characters`}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(combinedText);
                        setCopiedText(true);
                        setTimeout(() => setCopiedText(false), 2000);
                      }}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                    >
                      {copiedText ? (
                        <Check className="w-3.5 h-3.5 text-green-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedText ? 'Copied' : 'Copy Text'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const baseName = activeDoc.name.replace(/\.pdf$/i, '');
                        downloadBytes(
                          new TextEncoder().encode(combinedText),
                          `${baseName}.txt`,
                          'text/plain',
                        );
                      }}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download .txt</span>
                    </button>
                  </div>
                </div>

                <textarea
                  readOnly
                  rows={16}
                  value={isExtractingText ? 'Extracting text from PDF…' : combinedText}
                  className="w-full p-4 text-xs font-mono leading-relaxed bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:outline-none"
                />
              </div>
            )}
          </div>
        )
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div className="flex items-center gap-3">
              <label className="px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer transition-colors">
                Load .txt or .md File
                <input
                  type="file"
                  accept=".txt,.md,text/plain,text/markdown"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    setSourceFileName(f.name);
                    setSourceText(await f.text());
                  }}
                  className="hidden"
                />
              </label>
              <input
                type="text"
                value={sourceFileName}
                onChange={(e) => setSourceFileName(e.target.value)}
                placeholder="Output filename"
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isConvertingTextToPdf}
                onClick={() => handleConvertTextToPdf(false)}
                className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download PDF</span>
              </button>
              <button
                type="button"
                disabled={isConvertingTextToPdf}
                onClick={() => handleConvertTextToPdf(true)}
                className="px-4 py-2 text-xs font-semibold text-slate-800 border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
              >
                Open in Editor
              </button>
            </div>
          </div>

          <textarea
            rows={15}
            value={sourceText}
            onChange={(e) => setSourceText(e.target.value)}
            className="w-full p-4 text-sm font-mono leading-relaxed border border-slate-300 rounded-lg focus:outline-none focus:border-red-600"
          />
        </div>
      )}
    </div>
  );
};
