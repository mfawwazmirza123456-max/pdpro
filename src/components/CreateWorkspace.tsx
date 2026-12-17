import React, { useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Bold,
  Download,
  FileEdit,
  Highlighter,
  ImagePlus,
  Italic,
  List,
  ListOrdered,
  Trash2,
  Underline,
} from 'lucide-react';
import type {
  PageOrientation,
  PaperSize,
  RichDocumentBlock,
  RichTextRun,
} from '../types/pdf';
import {
  convertPdfToImagesZip,
  createRichDocumentPdf,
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

interface DocumentTemplate {
  id: string;
  label: string;
  title: string;
  subtitle: string;
  author: string;
  subject: string;
  html: string;
}

const DOCUMENT_TEMPLATES: DocumentTemplate[] = [
  {
    id: 'proposal',
    label: 'Business Proposal',
    title: 'Project Proposal & Scope',
    subtitle: 'December 2026',
    author: 'Prepared with PDFPro',
    subject: 'Client Engagement Proposal',
    html: `<p><span style="font-size: 15pt; font-weight: 700; color: #0F172A;">Executive Overview</span></p>
<p><span style="font-size: 11pt; color: #1E293B;">Use this visual editor to format headings, adjust font sizes, apply </span><span style="font-size: 11pt; color: #0F172A; background-color: #FEF08A;">text highlights</span><span style="font-size: 11pt; color: #1E293B;">, and customize page margins directly on the sheet.</span></p>
<p><span style="font-size: 13pt; font-weight: 700; color: #0F172A;">Key Deliverables</span></p>
<ul>
<li><span style="font-size: 11pt; color: #1E293B;"><b>Architecture Blueprint:</b> System specifications and interactive workflows</span></li>
<li><span style="font-size: 11pt; color: #1E293B;"><b>Visual Polish:</b> <i>Consistent typography</i>, custom stamps, and verified layout</span></li>
<li><span style="font-size: 11pt; color: #1E293B;"><b>Direct Signing:</b> <u>Open in Editor &amp; Sign</u> to place signatures immediately</span></li>
</ul>
<p><span style="font-size: 13pt; font-weight: 700; color: #0F172A;">Next Steps</span></p>
<p><span style="font-size: 11pt; color: #1E293B;">Click <b>Download PDF</b> when ready, or export individual pages as crisp PNG or JPEG images.</span></p>`,
  },
  {
    id: 'invoice',
    label: 'Consulting Invoice',
    title: 'Consulting Services Invoice',
    subtitle: 'Invoice #INV-2026-104  ·  Net 14 Days',
    author: 'Northbridge Advisory',
    subject: 'Invoice #INV-2026-104',
    html: `<p><span style="font-size: 13pt; font-weight: 700; color: #0F172A;">Bill To</span></p>
<p><span style="font-size: 11pt; color: #1E293B;">Acme Ventures LLC · Attn: Accounts Payable</span></p>
<p><span style="font-size: 13pt; font-weight: 700; color: #0F172A;">Services Rendered</span></p>
<ol>
<li><span style="font-size: 11pt; color: #1E293B;">Product Design &amp; Technical Architecture — <b>$2,400.00</b></span></li>
<li><span style="font-size: 11pt; color: #1E293B;">Frontend Implementation &amp; QA Review — <b>$1,850.00</b></span></li>
</ol>
<p><span style="font-size: 12pt; font-weight: 700; color: #0F172A; background-color: #BBF7D0;">Total Amount Due: $4,250.00 USD</span></p>
<p><span style="font-size: 10pt; color: #475569;"><i>Please reference Invoice #INV-2026-104 on wire or ACH remittances.</i></span></p>`,
  },
  {
    id: 'nda',
    label: 'NDA Summary',
    title: 'Mutual Non-Disclosure Agreement',
    subtitle: 'Effective Date: December 17, 2026',
    author: 'Legal & Compliance',
    subject: 'Confidentiality Agreement',
    html: `<p><span style="font-size: 13pt; font-weight: 700; color: #0F172A;">1. Purpose &amp; Confidential Information</span></p>
<p><span style="font-size: 11pt; color: #1E293B;">Both parties agree to protect all <u>proprietary specifications, financial data, and technical designs</u> disclosed during partnership discussions.</span></p>
<p><span style="font-size: 13pt; font-weight: 700; color: #0F172A;">2. Obligations</span></p>
<ul>
<li><span style="font-size: 11pt; color: #1E293B;">Restrict access strictly to authorized personnel with a need to know.</span></li>
<li><span style="font-size: 11pt; color: #1E293B;">Promptly return or destroy confidential materials upon written request.</span></li>
</ul>
<p style="text-align: center;"><span style="font-size: 10pt; font-weight: 700; color: #DC2626; background-color: #FECDD3;">STRICTLY CONFIDENTIAL — REVIEW BEFORE SIGNING</span></p>`,
  },
  {
    id: 'minutes',
    label: 'Meeting Minutes',
    title: 'Product Sync — Meeting Notes',
    subtitle: 'Weekly Leadership Review',
    author: 'Operations Team',
    subject: 'Weekly Sync Notes',
    html: `<p><span style="font-size: 13pt; font-weight: 700; color: #0F172A;">Key Decisions</span></p>
<ul>
<li><span style="font-size: 11pt; color: #1E293B;">Approved Q1 launch timeline and client onboarding checklist.</span></li>
<li><span style="font-size: 11pt; color: #1E293B;">Confirmed <span style="background-color: #BAE6FD;">design freeze on Friday at 5:00 PM</span>.</span></li>
</ul>
<p><span style="font-size: 13pt; font-weight: 700; color: #0F172A;">Action Items</span></p>
<ol>
<li><span style="font-size: 11pt; color: #1E293B;">Finalize partner contract draft and circulate for review.</span></li>
<li><span style="font-size: 11pt; color: #1E293B;">Prepare customer walkthrough materials ahead of release.</span></li>
</ol>`,
  },
  {
    id: 'blank',
    label: 'Blank Page',
    title: 'Untitled Document',
    subtitle: '',
    author: '',
    subject: '',
    html: `<p><span style="font-size: 11pt; color: #1E293B;">Start typing your document here. Use the formatting toolbar above to adjust font size, bold, italic, underline, colors, highlights, alignment, and lists.</span></p>`,
  },
];

const TEXT_COLORS = [
  { label: 'Ink Slate', value: '#0F172A' },
  { label: 'Muted Gray', value: '#475569' },
  { label: 'Crimson', value: '#DC2626' },
  { label: 'Royal Blue', value: '#1D4ED8' },
  { label: 'Emerald', value: '#15803D' },
];

const HIGHLIGHT_COLORS = [
  { label: 'None', value: null },
  { label: 'Yellow', value: '#FEF08A' },
  { label: 'Mint', value: '#BBF7D0' },
  { label: 'Sky', value: '#BAE6FD' },
  { label: 'Rose', value: '#FECDD3' },
];

const FONT_SIZE_OPTIONS = [10, 11, 12, 14, 16, 18, 24];

function normalizeCssColor(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const val = raw.trim().toLowerCase();
  if (!val || val === 'transparent' || val === 'rgba(0, 0, 0, 0)') return null;
  if (val.startsWith('#')) {
    if (val.length === 4) {
      return `#${val[1]}${val[1]}${val[2]}${val[2]}${val[3]}${val[3]}`.toUpperCase();
    }
    return val.slice(0, 7).toUpperCase();
  }
  const match = val.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
  if (!match) return null;
  if (match[4] !== undefined && Number(match[4]) === 0) return null;
  const toHex = (n: string) => Number(n).toString(16).padStart(2, '0').toUpperCase();
  return `#${toHex(match[1])}${toHex(match[2])}${toHex(match[3])}`;
}

function parseFontSizePt(raw: string | null | undefined, fallbackPt: number): number {
  if (!raw) return fallbackPt;
  const trimmed = raw.trim().toLowerCase();
  if (trimmed.endsWith('pt')) {
    const v = parseFloat(trimmed);
    return Number.isFinite(v) && v > 0 ? v : fallbackPt;
  }
  if (trimmed.endsWith('px')) {
    const v = parseFloat(trimmed);
    return Number.isFinite(v) && v > 0 ? Math.round(v * 0.75 * 10) / 10 : fallbackPt;
  }
  return fallbackPt;
}

interface StyleContext {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  fontSize: number;
  color: string;
  highlight: string | null;
}

function collectRunsFromNode(node: Node, ctx: StyleContext, out: RichTextRun[]) {
  if (node.nodeType === Node.TEXT_NODE) {
    const txt = node.textContent || '';
    if (txt.length > 0) {
      out.push({
        text: txt.replace(/\u00A0/g, ' '),
        bold: ctx.bold,
        italic: ctx.italic,
        underline: ctx.underline,
        fontSize: ctx.fontSize,
        color: ctx.color,
        highlight: ctx.highlight,
      });
    }
    return;
  }

  if (node.nodeType !== Node.ELEMENT_NODE) return;
  const el = node as HTMLElement;
  const tag = el.tagName;

  if (tag === 'BR') {
    if (out.length > 0) {
      out.push({ ...ctx, text: '\n' });
    }
    return;
  }

  const nextCtx: StyleContext = { ...ctx };
  if (tag === 'B' || tag === 'STRONG') nextCtx.bold = true;
  if (tag === 'I' || tag === 'EM') nextCtx.italic = true;
  if (tag === 'U') nextCtx.underline = true;
  if (tag === 'H1') {
    nextCtx.bold = true;
    nextCtx.fontSize = 18;
  } else if (tag === 'H2') {
    nextCtx.bold = true;
    nextCtx.fontSize = 15;
  } else if (tag === 'H3') {
    nextCtx.bold = true;
    nextCtx.fontSize = 13;
  }

  const s = el.style;
  if (s.fontWeight) {
    const fw = s.fontWeight.toLowerCase();
    if (fw === 'bold' || Number(fw) >= 600) nextCtx.bold = true;
    else if (fw === 'normal' || Number(fw) === 400) nextCtx.bold = false;
  }
  if (s.fontStyle === 'italic') nextCtx.italic = true;
  else if (s.fontStyle === 'normal') nextCtx.italic = false;

  const td = s.textDecorationLine || s.textDecoration || '';
  if (td.includes('underline')) nextCtx.underline = true;

  if (s.fontSize) {
    nextCtx.fontSize = parseFontSizePt(s.fontSize, nextCtx.fontSize);
  }
  const cNorm = normalizeCssColor(s.color);
  if (cNorm) nextCtx.color = cNorm;

  const bgNorm = normalizeCssColor(s.backgroundColor);
  if (bgNorm && bgNorm !== '#FFFFFF') nextCtx.highlight = bgNorm;
  else if (s.backgroundColor === 'transparent') nextCtx.highlight = null;

  for (const child of Array.from(el.childNodes)) {
    collectRunsFromNode(child, nextCtx, out);
  }
}

function splitRunsOnNewlines(runs: RichTextRun[]): RichTextRun[][] {
  const lines: RichTextRun[][] = [[]];
  for (const run of runs) {
    if (run.text === '\n') {
      lines.push([]);
    } else {
      lines[lines.length - 1].push(run);
    }
  }
  return lines;
}

function serializeEditorToBlocks(root: HTMLElement | null): RichDocumentBlock[] {
  if (!root) return [];
  const defaultCtx: StyleContext = {
    bold: false,
    italic: false,
    underline: false,
    fontSize: 11,
    color: '#1E293B',
    highlight: null,
  };

  const blocks: RichDocumentBlock[] = [];

  const processBlockElement = (
    el: Node,
    listType: 'none' | 'bullet' | 'number',
    listIndex: number,
  ) => {
    const runs: RichTextRun[] = [];
    let align: 'left' | 'center' | 'right' = 'left';

    if (el.nodeType === Node.ELEMENT_NODE) {
      const htmlEl = el as HTMLElement;
      const ta = htmlEl.style.textAlign;
      if (ta === 'center' || ta === 'right' || ta === 'left') {
        align = ta;
      }
      for (const child of Array.from(htmlEl.childNodes)) {
        collectRunsFromNode(child, defaultCtx, runs);
      }
    } else {
      collectRunsFromNode(el, defaultCtx, runs);
    }

    const lines = splitRunsOnNewlines(runs);
    lines.forEach((lineRuns, i) => {
      blocks.push({
        align,
        listType: i === 0 ? listType : 'none',
        listIndex,
        runs: lineRuns,
      });
    });
  };

  for (const child of Array.from(root.childNodes)) {
    if (child.nodeType === Node.ELEMENT_NODE) {
      const tag = (child as HTMLElement).tagName;
      if (tag === 'UL') {
        for (const li of Array.from(child.childNodes)) {
          if (li.nodeType === Node.ELEMENT_NODE && (li as HTMLElement).tagName === 'LI') {
            processBlockElement(li, 'bullet', 0);
          }
        }
        continue;
      }
      if (tag === 'OL') {
        let num = 1;
        for (const li of Array.from(child.childNodes)) {
          if (li.nodeType === Node.ELEMENT_NODE && (li as HTMLElement).tagName === 'LI') {
            processBlockElement(li, 'number', num++);
          }
        }
        continue;
      }
      processBlockElement(child, 'none', 0);
    } else if (child.nodeType === Node.TEXT_NODE && child.textContent?.trim()) {
      processBlockElement(child, 'none', 0);
    }
  }

  return blocks;
}

export const CreateWorkspace: React.FC<CreateWorkspaceProps> = ({ onOpenGeneratedInEditor }) => {
  const [subMode, setSubMode] = useState<'document' | 'draw' | 'images'>('document');

  // Rich document composer state
  const [templateId, setTemplateId] = useState('proposal');
  const [title, setTitle] = useState(DOCUMENT_TEMPLATES[0].title);
  const [subtitle, setSubtitle] = useState(DOCUMENT_TEMPLATES[0].subtitle);
  const [author, setAuthor] = useState(DOCUMENT_TEMPLATES[0].author);
  const [subject, setSubject] = useState(DOCUMENT_TEMPLATES[0].subject);
  const [paperSize, setPaperSize] = useState<PaperSize>('Letter');
  const [orientation, setOrientation] = useState<PageOrientation>('portrait');
  const [fontTheme, setFontTheme] = useState<'sans' | 'serif' | 'mono'>('sans');
  const [marginPt, setMarginPt] = useState<number>(56);
  const [lineSpacing, setLineSpacing] = useState<number>(1.45);
  const [headerText, setHeaderText] = useState('');
  const [footerText, setFooterText] = useState('');
  const [includePageNumbers, setIncludePageNumbers] = useState(true);

  // Active formatting toolbar indicators
  const [currentFontSize, setCurrentFontSize] = useState<number>(11);
  const [currentTextColor, setCurrentTextColor] = useState<string>('#0F172A');
  const [currentHighlight, setCurrentHighlight] = useState<string | null>(null);
  const [activeBold, setActiveBold] = useState(false);
  const [activeItalic, setActiveItalic] = useState(false);
  const [activeUnderline, setActiveUnderline] = useState(false);
  const [activeAlign, setActiveAlign] = useState<'left' | 'center' | 'right'>('left');

  const editorRef = useRef<HTMLDivElement | null>(null);
  const savedRangeRef = useRef<Range | null>(null);

  // Images to PDF state
  const [images, setImages] = useState<ImageItem[]>([]);
  const [imgPaperSize, setImgPaperSize] = useState<PaperSize>('A4');
  const [fitMode, setFitMode] = useState<'margin' | 'full' | 'original'>('margin');

  const [isBuilding, setIsBuilding] = useState(false);

  // Initialize WYSIWYG content cleanly on mount or when switching back to document mode
  useEffect(() => {
    if (subMode === 'document' && editorRef.current && !editorRef.current.innerHTML.trim()) {
      const tpl = DOCUMENT_TEMPLATES.find((t) => t.id === templateId) || DOCUMENT_TEMPLATES[0];
      editorRef.current.innerHTML = tpl.html;
    }
  }, [subMode, templateId]);

  const saveSelection = () => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !editorRef.current) return;
    const range = sel.getRangeAt(0);
    if (editorRef.current.contains(range.commonAncestorContainer)) {
      savedRangeRef.current = range.cloneRange();
    }
  };

  const restoreSelection = () => {
    const sel = window.getSelection();
    if (!sel || !editorRef.current) return;
    editorRef.current.focus();
    if (savedRangeRef.current) {
      sel.removeAllRanges();
      sel.addRange(savedRangeRef.current);
    }
  };

  const syncToolbarFromSelection = () => {
    saveSelection();
    try {
      setActiveBold(document.queryCommandState('bold'));
      setActiveItalic(document.queryCommandState('italic'));
      setActiveUnderline(document.queryCommandState('underline'));
      if (document.queryCommandState('justifyCenter')) setActiveAlign('center');
      else if (document.queryCommandState('justifyRight')) setActiveAlign('right');
      else setActiveAlign('left');
    } catch {
      // Ignore queryCommandState errors on detached ranges
    }
  };

  const runExec = (command: string, value?: string) => {
    restoreSelection();
    try {
      document.execCommand('styleWithCSS', false, 'true');
    } catch {
      // Ignore if unsupported
    }
    document.execCommand(command, false, value);
    syncToolbarFromSelection();
  };

  const applyFontSizePt = (pt: number) => {
    setCurrentFontSize(pt);
    restoreSelection();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);

    if (range.collapsed) {
      const span = document.createElement('span');
      span.style.fontSize = `${pt}pt`;
      span.appendChild(document.createTextNode('\u200B'));
      range.insertNode(span);
      const nextRange = document.createRange();
      nextRange.setStart(span.firstChild as Text, 1);
      nextRange.collapse(true);
      sel.removeAllRanges();
      sel.addRange(nextRange);
      savedRangeRef.current = nextRange.cloneRange();
      return;
    }

    const fragment = range.extractContents();
    // Clean nested font-size overrides inside extracted fragment
    fragment.querySelectorAll<HTMLElement>('[style]').forEach((el) => {
      if (el.style.fontSize) el.style.fontSize = '';
    });
    const wrapper = document.createElement('span');
    wrapper.style.fontSize = `${pt}pt`;
    wrapper.appendChild(fragment);
    range.insertNode(wrapper);

    const nextRange = document.createRange();
    nextRange.selectNodeContents(wrapper);
    sel.removeAllRanges();
    sel.addRange(nextRange);
    savedRangeRef.current = nextRange.cloneRange();
  };

  const applyHighlightColor = (color: string | null) => {
    setCurrentHighlight(color);
    restoreSelection();
    try {
      document.execCommand('styleWithCSS', false, 'true');
    } catch {
      // Ignore
    }
    document.execCommand('hiliteColor', false, color ?? 'transparent');
    syncToolbarFromSelection();
  };

  const handleLoadTemplate = (id: string) => {
    const tpl = DOCUMENT_TEMPLATES.find((t) => t.id === id);
    if (!tpl) return;
    setTemplateId(id);
    setTitle(tpl.title);
    setSubtitle(tpl.subtitle);
    setAuthor(tpl.author);
    setSubject(tpl.subject);
    if (editorRef.current) {
      editorRef.current.innerHTML = tpl.html;
    }
  };

  const buildPdfBytes = async (): Promise<Uint8Array> => {
    const blocks = serializeEditorToBlocks(editorRef.current);
    return createRichDocumentPdf({
      title,
      subtitle,
      author,
      subject,
      headerText,
      footerText,
      blocks,
      paperSize,
      orientation,
      fontTheme,
      marginPt,
      lineSpacing,
      includePageNumbers,
    });
  };

  const handleGenerateDocument = async (openInEditor: boolean) => {
    setIsBuilding(true);
    try {
      const bytes = await buildPdfBytes();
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
      const pdfBytes = await buildPdfBytes();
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

  const handleExportPlainText = () => {
    const base = title.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'document';
    const bodyText = editorRef.current?.innerText?.trim() || '';
    const content = [
      title.trim(),
      [subtitle.trim(), author.trim()].filter(Boolean).join(' · '),
      bodyText,
    ]
      .filter(Boolean)
      .join('\n\n');
    downloadBytes(new TextEncoder().encode(content), `${base}.txt`, 'text/plain');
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

  const previewPaddingPx = marginPt <= 40 ? 28 : marginPt >= 70 ? 52 : 40;

  return (
    <div className="max-w-7xl mx-auto px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Create PDF</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Design formatted documents visually, draw freehand sketches, or compile images into a
            multi-page PDF.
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
            Document Studio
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
          {/* Left PDF Options & Details Panel */}
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
            {/* Template Starter Picker */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-2">
                Start from Template
              </label>
              <div className="flex flex-wrap gap-1.5">
                {DOCUMENT_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => handleLoadTemplate(tpl.id)}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border transition-colors cursor-pointer ${
                      templateId === tpl.id
                        ? 'border-red-600 bg-red-50 text-red-700'
                        : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Header Metadata */}
            <div className="space-y-3 pt-4 border-t border-slate-100">
              <div className="text-xs font-semibold text-slate-800">Document Header &amp; Info</div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Document Title
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Enter document title"
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-red-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Subtitle / Date
                  </label>
                  <input
                    type="text"
                    value={subtitle}
                    onChange={(e) => setSubtitle(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-red-600"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">Author</label>
                  <input
                    type="text"
                    value={author}
                    onChange={(e) => setAuthor(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-red-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  PDF Subject Metadata
                </label>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Optional PDF file subject"
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-red-600"
                />
              </div>
            </div>

            {/* Page Layout & PDF Options */}
            <div className="space-y-3 pt-4 border-t border-slate-100">
              <div className="text-xs font-semibold text-slate-800">Page &amp; PDF Options</div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Paper Size
                  </label>
                  <select
                    value={paperSize}
                    onChange={(e) => setPaperSize(e.target.value as PaperSize)}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Letter">US Letter (8.5 × 11)</option>
                    <option value="A4">A4 (210 × 297 mm)</option>
                    <option value="Legal">US Legal (8.5 × 14)</option>
                    <option value="Tabloid">Tabloid (11 × 17)</option>
                    <option value="A5">A5 (148 × 210 mm)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Orientation
                  </label>
                  <select
                    value={orientation}
                    onChange={(e) => setOrientation(e.target.value as PageOrientation)}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="portrait">Portrait</option>
                    <option value="landscape">Landscape</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Margins
                  </label>
                  <select
                    value={marginPt}
                    onChange={(e) => setMarginPt(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value={36}>Compact (0.5 in)</option>
                    <option value={56}>Standard (0.78 in)</option>
                    <option value={76}>Wide (1.05 in)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Line Spacing
                  </label>
                  <select
                    value={lineSpacing}
                    onChange={(e) => setLineSpacing(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value={1.25}>Tight (1.25×)</option>
                    <option value={1.45}>Balanced (1.45×)</option>
                    <option value={1.7}>Relaxed (1.70×)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Document Typeface
                </label>
                <select
                  value={fontTheme}
                  onChange={(e) => setFontTheme(e.target.value as 'sans' | 'serif' | 'mono')}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="sans">Modern Sans (Helvetica)</option>
                  <option value="serif">Editorial Serif (Times Roman)</option>
                  <option value="mono">Technical Mono (Courier)</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Running Header
                  </label>
                  <input
                    type="text"
                    value={headerText}
                    onChange={(e) => setHeaderText(e.target.value)}
                    placeholder="Optional top note"
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-red-600"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Running Footer
                  </label>
                  <input
                    type="text"
                    value={footerText}
                    onChange={(e) => setFooterText(e.target.value)}
                    placeholder="Optional bottom note"
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-red-600"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={includePageNumbers}
                  onChange={(e) => setIncludePageNumbers(e.target.checked)}
                  className="rounded border-slate-300 accent-red-600"
                />
                Include footer page numbers
              </label>
            </div>

            {/* Export Controls */}
            <div className="space-y-2.5 pt-4 border-t border-slate-100">
              <button
                type="button"
                disabled={isBuilding}
                onClick={() => handleGenerateDocument(false)}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isBuilding ? 'Building PDF…' : 'Download PDF'}</span>
              </button>

              <button
                type="button"
                disabled={isBuilding}
                onClick={() => handleGenerateDocument(true)}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
              >
                <FileEdit className="w-3.5 h-3.5" />
                <span>Open in Editor &amp; Sign</span>
              </button>

              <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 text-xs">
                <span className="text-slate-500 font-medium">Other formats:</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isBuilding}
                    onClick={() => handleExportDocumentAsImages('image/png')}
                    className="px-2.5 py-1.5 font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                  >
                    PNG
                  </button>
                  <button
                    type="button"
                    disabled={isBuilding}
                    onClick={() => handleExportDocumentAsImages('image/jpeg')}
                    className="px-2.5 py-1.5 font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                  >
                    JPEG
                  </button>
                  <button
                    type="button"
                    onClick={handleExportPlainText}
                    className="px-2.5 py-1.5 font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                  >
                    Text (.txt)
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Right Visual Rich Text Toolbar & Editable Document Sheet */}
          <div className="lg:col-span-8 bg-[#EAECEF] border border-slate-200 rounded-xl overflow-hidden flex flex-col">
            {/* Rich Formatting Toolbar */}
            <div className="bg-white border-b border-slate-200 px-3 py-2 flex flex-wrap items-center gap-2">
              {/* Font Size Dropdown */}
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-medium text-slate-500">Size</span>
                <select
                  value={currentFontSize}
                  onChange={(e) => applyFontSizePt(Number(e.target.value))}
                  aria-label="Font size"
                  className="px-2 py-1 text-xs font-mono border border-slate-300 rounded-md bg-white cursor-pointer tabular-nums"
                >
                  {FONT_SIZE_OPTIONS.map((pt) => (
                    <option key={pt} value={pt}>
                      {pt} pt
                    </option>
                  ))}
                </select>
              </div>

              {/* Bold / Italic / Underline */}
              <div className="flex items-center gap-0.5 border-l border-slate-200 pl-2">
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => runExec('bold')}
                  title="Bold"
                  className={`p-1.5 rounded-md cursor-pointer transition-colors ${
                    activeBold
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Bold className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => runExec('italic')}
                  title="Italic"
                  className={`p-1.5 rounded-md cursor-pointer transition-colors ${
                    activeItalic
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Italic className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => runExec('underline')}
                  title="Underline"
                  className={`p-1.5 rounded-md cursor-pointer transition-colors ${
                    activeUnderline
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Underline className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Text Color Swatches */}
              <div className="flex items-center gap-1 border-l border-slate-200 pl-2">
                <span className="text-[11px] font-medium text-slate-500 mr-0.5">Color</span>
                {TEXT_COLORS.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    title={c.label}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setCurrentTextColor(c.value);
                      runExec('foreColor', c.value);
                    }}
                    className={`w-5 h-5 rounded-full border-2 cursor-pointer transition-transform ${
                      currentTextColor === c.value
                        ? 'border-slate-900 scale-110'
                        : 'border-slate-200'
                    }`}
                    style={{ backgroundColor: c.value }}
                  />
                ))}
              </div>

              {/* Highlight Swatches */}
              <div className="flex items-center gap-1 border-l border-slate-200 pl-2">
                <Highlighter className="w-3.5 h-3.5 text-slate-500 mr-0.5" />
                {HIGHLIGHT_COLORS.map((h) => (
                  <button
                    key={h.label}
                    type="button"
                    title={`Highlight: ${h.label}`}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => applyHighlightColor(h.value)}
                    className={`w-5 h-5 rounded border cursor-pointer flex items-center justify-center text-[10px] font-bold ${
                      currentHighlight === h.value
                        ? 'border-slate-900 ring-1 ring-slate-900'
                        : 'border-slate-300'
                    }`}
                    style={{ backgroundColor: h.value || '#FFFFFF' }}
                  >
                    {h.value === null ? '×' : ''}
                  </button>
                ))}
              </div>

              {/* Alignment */}
              <div className="flex items-center gap-0.5 border-l border-slate-200 pl-2">
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => runExec('justifyLeft')}
                  title="Align left"
                  className={`p-1.5 rounded-md cursor-pointer ${
                    activeAlign === 'left'
                      ? 'bg-slate-200 text-slate-900'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <AlignLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => runExec('justifyCenter')}
                  title="Align center"
                  className={`p-1.5 rounded-md cursor-pointer ${
                    activeAlign === 'center'
                      ? 'bg-slate-200 text-slate-900'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <AlignCenter className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => runExec('justifyRight')}
                  title="Align right"
                  className={`p-1.5 rounded-md cursor-pointer ${
                    activeAlign === 'right'
                      ? 'bg-slate-200 text-slate-900'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <AlignRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Lists */}
              <div className="flex items-center gap-0.5 border-l border-slate-200 pl-2">
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => runExec('insertUnorderedList')}
                  title="Bullet list"
                  className="p-1.5 text-slate-700 hover:bg-slate-100 rounded-md cursor-pointer"
                >
                  <List className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => runExec('insertOrderedList')}
                  title="Numbered list"
                  className="p-1.5 text-slate-700 hover:bg-slate-100 rounded-md cursor-pointer"
                >
                  <ListOrdered className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Interactive Paper Surface */}
            <div className="p-6 sm:p-8 flex flex-col items-center overflow-auto studio-scroll">
              <div className="w-full max-w-2xl flex items-center justify-between text-xs text-slate-500 mb-3 tabular-nums">
                <span>Click anywhere on the sheet below to write &amp; format</span>
                <span>
                  {paperSize} · {orientation} · {marginPt}pt margins
                </span>
              </div>

              <div
                className={`w-full bg-white shadow-sm border border-slate-300/80 min-h-[640px] flex flex-col justify-between ${
                  orientation === 'landscape' ? 'max-w-3xl' : 'max-w-xl'
                }`}
                style={{
                  paddingLeft: previewPaddingPx,
                  paddingRight: previewPaddingPx,
                  paddingTop: Math.max(24, previewPaddingPx - 8),
                  paddingBottom: 24,
                  fontFamily:
                    fontTheme === 'serif'
                      ? 'Georgia, serif'
                      : fontTheme === 'mono'
                        ? 'var(--font-mono)'
                        : 'Helvetica, Arial, sans-serif',
                }}
              >
                <div>
                  {headerText.trim() && (
                    <div className="text-[10px] text-slate-400 mb-4">{headerText}</div>
                  )}

                  {(title.trim() || subtitle.trim() || author.trim()) && (
                    <div className="pb-3 mb-5 border-b border-slate-200">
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

                  <div
                    ref={editorRef}
                    contentEditable
                    suppressContentEditableWarning
                    onKeyUp={syncToolbarFromSelection}
                    onMouseUp={syncToolbarFromSelection}
                    onBlur={saveSelection}
                    style={{ lineHeight: lineSpacing }}
                    className="min-h-[420px] outline-none text-slate-800 space-y-2.5 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_li]:my-1"
                  />
                </div>

                {(footerText.trim() || includePageNumbers) && (
                  <div className="pt-8 flex items-center justify-between text-[10px] text-slate-400 tabular-nums">
                    <span>{footerText.trim()}</span>
                    {includePageNumbers && (
                      <span className={footerText.trim() ? '' : 'mx-auto'}>Page 1 of 1</span>
                    )}
                  </div>
                )}
              </div>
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
                <option value="Tabloid">Tabloid (11 × 17)</option>
                <option value="A5">A5</option>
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
