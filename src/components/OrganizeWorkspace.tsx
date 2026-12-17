import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Download,
  FileEdit,
  FilePlus2,
  FolderArchive,
  RotateCw,
  Trash2,
} from 'lucide-react';
import type { LoadedPdfDocument } from '../types/pdf';
import {
  destroyPdfJsDocument,
  downloadBytes,
  loadPdfJsDocument,
  mergeOrganizePdfs,
  renderPageToDataUrl,
  splitPdfToZip,
} from '../utils/pdfEngine';

interface OrganizeWorkspaceProps {
  activeDoc: LoadedPdfDocument | null;
  onOpenGeneratedInEditor: (bytes: Uint8Array, name: string) => void;
}

interface OrganizePageItem {
  id: string;
  sourceId: string;
  sourceName: string;
  pageIndex: number;
  rotation: number;
  thumbUrl: string;
  selected: boolean;
}

export const OrganizeWorkspace: React.FC<OrganizeWorkspaceProps> = ({
  activeDoc,
  onOpenGeneratedInEditor,
}) => {
  const [sources, setSources] = useState<Map<string, Uint8Array>>(new Map());
  const [items, setItems] = useState<OrganizePageItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const appendPdfBytes = async (id: string, name: string, bytes: Uint8Array) => {
    setIsLoading(true);
    try {
      const proxy = await loadPdfJsDocument(bytes);
      const nextItems: OrganizePageItem[] = [];
      for (let i = 1; i <= proxy.numPages; i++) {
        const rendered = await renderPageToDataUrl(proxy, i, 0.45, 'image/jpeg', 0.85);
        nextItems.push({
          id: `org-${crypto.randomUUID().slice(0, 8)}`,
          sourceId: id,
          sourceName: name,
          pageIndex: i - 1,
          rotation: 0,
          thumbUrl: rendered.dataUrl,
          selected: false,
        });
      }
      destroyPdfJsDocument(proxy);

      setSources((prev) => {
        const map = new Map(prev);
        map.set(id, bytes);
        return map;
      });
      setItems((prev) => [...prev, ...nextItems]);
    } finally {
      setIsLoading(false);
    }
  };

  // Seed with activeDoc when opened if list is empty
  useEffect(() => {
    if (activeDoc && items.length === 0 && !sources.has(activeDoc.id)) {
      appendPdfBytes(activeDoc.id, activeDoc.name, activeDoc.bytes).catch(console.error);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeDoc]);

  const handleAddFiles = async (files: FileList | null) => {
    if (!files) return;
    for (const file of Array.from(files)) {
      if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) continue;
      const bytes = new Uint8Array(await file.arrayBuffer());
      await appendPdfBytes(`src-${crypto.randomUUID().slice(0, 8)}`, file.name, bytes);
    }
  };

  const selectedCount = items.filter((i) => i.selected).length;

  const handleCompile = async (onlySelected: boolean, openInEditor: boolean) => {
    const target = onlySelected ? items.filter((i) => i.selected) : items;
    if (target.length === 0) return;
    setIsSaving(true);
    try {
      const bytes = await mergeOrganizePdfs(
        sources,
        target.map((t) => ({
          sourceId: t.sourceId,
          pageIndex: t.pageIndex,
          rotation: t.rotation,
        })),
      );
      const outName = onlySelected ? 'extracted-pages.pdf' : 'merged-organized.pdf';
      if (openInEditor) {
        onOpenGeneratedInEditor(bytes, outName);
      } else {
        downloadBytes(bytes, outName);
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleSplitAllToZip = async () => {
    if (items.length === 0) return;
    setIsSaving(true);
    try {
      const combined = await mergeOrganizePdfs(
        sources,
        items.map((t) => ({
          sourceId: t.sourceId,
          pageIndex: t.pageIndex,
          rotation: t.rotation,
        })),
      );
      const zipBlob = await splitPdfToZip(combined, activeDoc?.name || 'split-pages');
      downloadBytes(zipBlob, 'split_pages.zip', 'application/zip');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Merge, Split &amp; Organize PDFs
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Combine multiple PDF files, reorder or rotate pages, extract selections, or split
            every page into separate files.
          </p>
        </div>

        <label className="flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap">
          <FilePlus2 className="w-4 h-4" />
          <span>Add PDF Files</span>
          <input
            type="file"
            accept=".pdf,application/pdf"
            multiple
            onChange={(e) => handleAddFiles(e.target.files)}
            className="hidden"
          />
        </label>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        {items.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div className="text-xs text-slate-600 tabular-nums">
              <span className="font-semibold text-slate-900">{items.length} total pages</span>
              {selectedCount > 0 && <span> · {selectedCount} selected</span>}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {selectedCount > 0 && (
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => handleCompile(true, false)}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Extract Selected ({selectedCount})
                </button>
              )}

              <button
                type="button"
                disabled={isSaving}
                onClick={handleSplitAllToZip}
                className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
              >
                <FolderArchive className="w-3.5 h-3.5" />
                <span>Split All (.zip)</span>
              </button>

              <button
                type="button"
                disabled={isSaving}
                onClick={() => handleCompile(false, true)}
                className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
              >
                <FileEdit className="w-3.5 h-3.5" />
                <span>Open in Editor</span>
              </button>

              <button
                type="button"
                disabled={isSaving}
                onClick={() => handleCompile(false, false)}
                className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isSaving ? 'Processing…' : 'Merge & Download PDF'}</span>
              </button>
            </div>
          </div>
        )}

        {isLoading ? (
          <div className="py-12 text-center text-sm text-slate-500">Loading PDF pages…</div>
        ) : items.length === 0 ? (
          <div className="py-14 text-center border border-dashed border-slate-300 rounded-xl bg-slate-50/70 space-y-3">
            <p className="text-sm font-medium text-slate-700">No PDF files queued yet</p>
            <p className="text-xs text-slate-500">
              Add one or more PDF files to reorder pages, merge documents, or split pages out.
            </p>
            <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer">
              Choose PDF Files
              <input
                type="file"
                accept=".pdf,application/pdf"
                multiple
                onChange={(e) => handleAddFiles(e.target.files)}
                className="hidden"
              />
            </label>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {items.map((item, idx) => (
              <div
                key={item.id}
                className={`border rounded-lg p-2.5 flex flex-col justify-between gap-2.5 transition-colors ${
                  item.selected
                    ? 'border-red-600 bg-red-50/30'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-1.5 text-[11px] font-mono font-medium text-slate-600 tabular-nums cursor-pointer">
                    <input
                      type="checkbox"
                      checked={item.selected}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((x) =>
                            x.id === item.id ? { ...x, selected: e.target.checked } : x,
                          ),
                        )
                      }
                      className="rounded border-slate-300 accent-red-600"
                    />
                    <span>{String(idx + 1).padStart(2, '0')}</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setItems((prev) => prev.filter((x) => x.id !== item.id))}
                    title="Remove page"
                    className="p-1 text-slate-400 hover:text-red-600 rounded cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="aspect-[3/4] bg-slate-50 border border-slate-200 rounded overflow-hidden flex items-center justify-center p-1">
                  <img
                    src={item.thumbUrl}
                    alt={`${item.sourceName} page ${item.pageIndex + 1}`}
                    style={{ transform: `rotate(${item.rotation}deg)` }}
                    className="max-w-full max-h-full object-contain transition-transform duration-150"
                  />
                </div>

                <div className="text-[11px] text-slate-500 truncate" title={item.sourceName}>
                  {item.sourceName} · p.{item.pageIndex + 1}
                </div>

                <div className="flex items-center justify-between pt-1.5 border-t border-slate-100">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() =>
                      setItems((prev) => {
                        const copy = [...prev];
                        [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                        return copy;
                      })
                    }
                    className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30 rounded hover:bg-slate-100 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setItems((prev) =>
                        prev.map((x) =>
                          x.id === item.id ? { ...x, rotation: (x.rotation + 90) % 360 } : x,
                        ),
                      )
                    }
                    title="Rotate 90°"
                    className="p-1 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100 cursor-pointer"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === items.length - 1}
                    onClick={() =>
                      setItems((prev) => {
                        const copy = [...prev];
                        [copy[idx], copy[idx + 1]] = [copy[idx + 1], copy[idx]];
                        return copy;
                      })
                    }
                    className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30 rounded hover:bg-slate-100 cursor-pointer"
                  >
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
