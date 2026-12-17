export type WorkspaceMode = 'editor' | 'create' | 'convert' | 'organize' | 'protect';

export type EditorTool =
  | 'select'
  | 'text'
  | 'signature'
  | 'draw'
  | 'highlight'
  | 'redact'
  | 'stamp'
  | 'image'
  | 'shape';

export type PdfFontChoice = 'Helvetica' | 'TimesRoman' | 'Courier';

export type StampVariant = 'outline' | 'double' | 'solid' | 'dashed';

export interface BaseAnnotation {
  id: string;
  pageId: string;
  /** Normalized coordinates 0..1 relative to current page display box */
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
  subText?: string;
  color: string;
  variant: StampVariant;
  rotation: number; // degrees, e.g. -12 to 12
}

export type ShapeKind = 'rect' | 'circle' | 'check';

export interface ShapeAnnotation extends BaseAnnotation {
  type: 'shape';
  shape: ShapeKind;
  color: string;
  strokeWidth: number;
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
  | ShapeAnnotation
  | DrawAnnotation;

export interface EditorPage {
  id: string;
  /** 0-based index in the source PDF document (-1 indicates an appended blank page) */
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

export interface SavedStamp {
  id: string;
  text: string;
  subText?: string;
  color: string;
  variant: StampVariant;
  rotation: number;
  createdAt: number;
}

export type PaperSize = 'A4' | 'Letter' | 'Legal' | 'Tabloid' | 'A5';
export type PageOrientation = 'portrait' | 'landscape';

export interface RichTextRun {
  text: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  fontSize: number; // pt
  color: string;
  highlight: string | null;
}

export interface RichDocumentBlock {
  align: 'left' | 'center' | 'right';
  listType: 'none' | 'bullet' | 'number';
  listIndex: number;
  runs: RichTextRun[];
}
