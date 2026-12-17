export type WorkspaceMode = 'editor' | 'create' | 'convert' | 'organize' | 'protect';

export type EditorTool =
  | 'select'
  | 'text'
  | 'signature'
  | 'draw'
  | 'highlight'
  | 'redact'
  | 'stamp'
  | 'image';

export type PdfFontChoice = 'Helvetica' | 'TimesRoman' | 'Courier';

export interface BaseAnnotation {
  id: string;
  pageId: string;
  /** Normalized coordinates 0..1 relative to unrotated/current page display box */
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TextAnnotation extends BaseAnnotation {
  type: 'text';
  text: string;
  fontSize: number; // PDF points (e.g. 14)
  color: string; // Hex color
  fontFamily: PdfFontChoice;
  bold: boolean;
}

export interface SignatureAnnotation extends BaseAnnotation {
  type: 'signature';
  dataUrl: string;
  label?: string;
}

export interface ImageAnnotation extends BaseAnnotation {
  type: 'image';
  dataUrl: string;
  fileName: string;
}

export interface BoxAnnotation extends BaseAnnotation {
  type: 'highlight' | 'redact';
  color: string;
  opacity: number;
}

export interface StampAnnotation extends BaseAnnotation {
  type: 'stamp';
  text: string;
  color: string;
}

export interface DrawPoint {
  x: number; // Normalized 0..1
  y: number; // Normalized 0..1
}

export interface DrawAnnotation {
  id: string;
  pageId: string;
  type: 'draw';
  points: DrawPoint[];
  color: string;
  strokeWidth: number; // In PDF points
}

export type PdfAnnotation =
  | TextAnnotation
  | SignatureAnnotation
  | ImageAnnotation
  | BoxAnnotation
  | StampAnnotation
  | DrawAnnotation;

export interface EditorPage {
  id: string;
  /** 0-based index in the source PDF document */
  sourcePageIndex: number;
  /** Additional rotation in degrees (0, 90, 180, 270) */
  rotation: number;
  /** Native PDF width in points */
  widthPt: number;
  /** Native PDF height in points */
  heightPt: number;
}

export interface LoadedPdfDocument {
  id: string;
  name: string;
  bytes: Uint8Array;
  pageCount: number;
  fileSize: number;
  password?: string;
}

export interface SavedSignature {
  id: string;
  label: string;
  dataUrl: string;
  createdAt: number;
}

export type PaperSize = 'A4' | 'Letter' | 'Legal';
export type PageOrientation = 'portrait' | 'landscape';
