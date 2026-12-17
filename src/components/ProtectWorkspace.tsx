import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import type { LoadedPdfDocument } from '../types/pdf';
import {
  downloadBytes,
  formatBytes,
  protectAndEncryptPdf,
  readPdfMetadata,
  verifyProtectedPdfPassword,
} from '../utils/pdfEngine';

interface ProtectWorkspaceProps {
  activeDoc: LoadedPdfDocument | null;
  onOpenPdfFile: (file: File) => void;
  onLoadSamplePdf: () => void;
}

function getPasswordStrength(pw: string): { label: string; score: number; barColor: string } {
  if (!pw) return { label: 'None', score: 0, barColor: 'bg-slate-200' };
  let score = 0;
  if (pw.length >= 6) score += 1;
  if (pw.length >= 10) score += 1;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score += 1;
  if (/[0-9]/.test(pw) || /[^A-Za-z0-9]/.test(pw)) score += 1;

  if (score <= 1) return { label: 'Weak', score: 1, barColor: 'bg-red-600' };
  if (score === 2) return { label: 'Fair', score: 2, barColor: 'bg-amber-500' };
  if (score === 3) return { label: 'Good', score: 3, barColor: 'bg-emerald-600' };
  return { label: 'Strong', score: 4, barColor: 'bg-emerald-600' };
}

export const ProtectWorkspace: React.FC<ProtectWorkspaceProps> = ({
  activeDoc,
  onOpenPdfFile,
  onLoadSamplePdf,
}) => {
  const [userPassword, setUserPassword] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [showUserPw, setShowUserPw] = useState(false);

  const [allowPrinting, setAllowPrinting] = useState(true);
  const [allowCopying, setAllowCopying] = useState(false);
  const [allowModifying, setAllowModifying] = useState(false);
  const [allowFillingForms, setAllowFillingForms] = useState(true);

  // Watermark & Metadata
  const [enableWatermark, setEnableWatermark] = useState(false);
  const [watermarkText, setWatermarkText] = useState('CONFIDENTIAL');
  const [watermarkOpacity, setWatermarkOpacity] = useState(0.18);
  const [watermarkColor, setWatermarkColor] = useState('#DC2626');

  const [stripMetadata, setStripMetadata] = useState(false);
  const [metaTitle, setMetaTitle] = useState('');
  const [metaAuthor, setMetaAuthor] = useState('');
  const [sourceIsEncrypted, setSourceIsEncrypted] = useState(false);

  const [isEncrypting, setIsEncrypting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  // Result + Verification state
  const [protectedResult, setProtectedResult] = useState<{
    bytes: Uint8Array;
    filename: string;
    downloadUrl: string;
    lockedWithoutPw: boolean;
  } | null>(null);
  const [testPasswordInput, setTestPasswordInput] = useState('');
  const [verifyMsg, setVerifyMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    setProtectedResult(null);
    setVerifyMsg(null);
    setErrorMsg(null);
    if (!activeDoc) {
      setSourceIsEncrypted(false);
      return;
    }
    readPdfMetadata(activeDoc.bytes)
      .then((meta) => {
        setMetaTitle(meta.title);
        setMetaAuthor(meta.author);
        setSourceIsEncrypted(meta.isEncrypted);
      })
      .catch(() => {
        setMetaTitle('');
        setMetaAuthor('');
        setSourceIsEncrypted(false);
      });
  }, [activeDoc]);

  useEffect(() => {
    return () => {
      if (protectedResult?.downloadUrl) {
        URL.revokeObjectURL(protectedResult.downloadUrl);
      }
    };
  }, [protectedResult]);

  const strength = getPasswordStrength(userPassword);

  const handleProtect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDoc) return;
    setErrorMsg(null);
    setVerifyMsg(null);

    if (!userPassword.trim() && !ownerPassword.trim()) {
      setErrorMsg('Enter an Open Password or an Owner Permissions Password to encrypt the PDF.');
      return;
    }

    setIsEncrypting(true);
    try {
      const encryptedBytes = await protectAndEncryptPdf(activeDoc.bytes, {
        userPassword: userPassword.trim(),
        ownerPassword: ownerPassword.trim(),
        allowPrinting,
        allowModifying,
        allowCopying,
        allowFillingForms,
        watermarkText: enableWatermark ? watermarkText : undefined,
        watermarkOpacity,
        watermarkColor,
        metadata: {
          stripExisting: stripMetadata,
          title: stripMetadata ? undefined : metaTitle,
          author: stripMetadata ? undefined : metaAuthor,
        },
      });

      const baseName = activeDoc.name.replace(/\.pdf$/i, '');
      const outName = `${baseName}_protected.pdf`;

      // Verify encryption check without password
      const unauthCheck = await verifyProtectedPdfPassword(encryptedBytes);
      const blob = new Blob([encryptedBytes.slice()], { type: 'application/pdf' });
      const downloadUrl = URL.createObjectURL(blob);

      setProtectedResult((prev) => {
        if (prev?.downloadUrl) URL.revokeObjectURL(prev.downloadUrl);
        return {
          bytes: encryptedBytes,
          filename: outName,
          downloadUrl,
          lockedWithoutPw: unauthCheck.requiresPassword,
        };
      });
      setTestPasswordInput('');
      downloadBytes(encryptedBytes, outName);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to encrypt PDF.');
    } finally {
      setIsEncrypting(false);
    }
  };

  const handleTestVerifyPassword = async () => {
    if (!protectedResult) return;
    const res = await verifyProtectedPdfPassword(protectedResult.bytes, testPasswordInput);
    if (res.ok) {
      setVerifyMsg({
        ok: true,
        text: `Unlocked successfully · ${res.pageCount} pages decrypted`,
      });
    } else {
      setVerifyMsg({
        ok: false,
        text: res.requiresPassword ? 'Incorrect password' : res.error || 'Verification failed',
      });
    }
  };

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
      className="max-w-5xl mx-auto px-6 py-8 space-y-6"
    >
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">
          Protect &amp; Encrypt PDF
        </h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Lock any PDF with 128-bit password encryption, set reader permissions, stamp diagonal
          watermarks, and sanitize metadata locally in your browser.
        </p>
      </div>

      {!activeDoc ? (
        <div
          className={`bg-white border-2 border-dashed rounded-xl p-12 text-center space-y-4 transition-colors ${
            dragOver ? 'border-red-600 bg-red-50/40' : 'border-slate-300'
          }`}
        >
          <div className="w-12 h-12 mx-auto rounded-lg bg-slate-100 flex items-center justify-center text-slate-600">
            <Upload className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Drop or select a PDF to protect
            </h2>
            <p className="text-sm text-slate-500 mt-1">
              Your document and password never leave your browser.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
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
            <button
              type="button"
              onClick={onLoadSamplePdf}
              className="px-5 py-2.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer transition-colors"
            >
              Try Sample Agreement
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleProtect} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Security Form */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
            {/* Active file bar */}
            <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
              <div className="text-xs min-w-0">
                <div className="font-semibold text-slate-900 truncate">{activeDoc.name}</div>
                <div className="text-slate-500 tabular-nums">
                  {activeDoc.pageCount} pages · {formatBytes(activeDoc.fileSize)}
                </div>
              </div>
              <label className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-md cursor-pointer shrink-0">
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

            {sourceIsEncrypted && (
              <div className="p-3 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg">
                This PDF already contains encryption headers. Choose an unencrypted PDF before
                applying a new password.
              </div>
            )}

            {/* Passwords */}
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Open Password (Required to open PDF)
                </label>
                <div className="relative">
                  <input
                    type={showUserPw ? 'text' : 'password'}
                    value={userPassword}
                    onChange={(e) => setUserPassword(e.target.value)}
                    placeholder="Enter document open password"
                    className="w-full pr-10 pl-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-red-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowUserPw((s) => !s)}
                    aria-label={showUserPw ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showUserPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                {userPassword && (
                  <div className="mt-2 flex items-center gap-3">
                    <div className="flex-1 grid grid-cols-4 gap-1 h-1.5">
                      {[1, 2, 3, 4].map((step) => (
                        <div
                          key={step}
                          className={`rounded-full ${
                            step <= strength.score ? strength.barColor : 'bg-slate-200'
                          }`}
                        />
                      ))}
                    </div>
                    <span className="text-[11px] font-semibold text-slate-600">
                      Strength: {strength.label}
                    </span>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Owner / Permissions Password (Optional)
                </label>
                <input
                  type="password"
                  value={ownerPassword}
                  onChange={(e) => setOwnerPassword(e.target.value)}
                  placeholder="Leave blank to match Open Password"
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-red-600"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Tip: Leave Open Password blank and set only an Owner Password to allow opening
                  without a prompt while restricting printing or copying.
                </p>
              </div>
            </div>

            {/* Permissions */}
            <div className="pt-4 border-t border-slate-100 space-y-2.5">
              <div className="text-xs font-semibold text-slate-800">Reader Permissions</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowPrinting}
                    onChange={(e) => setAllowPrinting(e.target.checked)}
                    className="rounded border-slate-300 accent-red-600"
                  />
                  Allow printing document
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowCopying}
                    onChange={(e) => setAllowCopying(e.target.checked)}
                    className="rounded border-slate-300 accent-red-600"
                  />
                  Allow copying text &amp; graphics
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowFillingForms}
                    onChange={(e) => setAllowFillingForms(e.target.checked)}
                    className="rounded border-slate-300 accent-red-600"
                  />
                  Allow filling forms &amp; signing
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowModifying}
                    onChange={(e) => setAllowModifying(e.target.checked)}
                    className="rounded border-slate-300 accent-red-600"
                  />
                  Allow modifying pages
                </label>
              </div>
            </div>

            {errorMsg && (
              <div className="p-3 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg">
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={isEncrypting || sourceIsEncrypted}
              className="w-full flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
            >
              <Lock className="w-4 h-4" />
              <span>{isEncrypting ? 'Encrypting PDF…' : 'Encrypt & Download Protected PDF'}</span>
            </button>

            {protectedResult && (
              <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2 text-xs text-emerald-900">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold">
                        Encrypted {protectedResult.filename} (
                        {formatBytes(protectedResult.bytes.byteLength)})
                      </div>
                      <div className="text-emerald-700 mt-0.5">
                        {protectedResult.lockedWithoutPw
                          ? 'Verified: PDF requires your Open Password to view.'
                          : 'Reader permission restrictions applied (opens without prompt).'}
                      </div>
                    </div>
                  </div>
                  <a
                    href={protectedResult.downloadUrl}
                    download={protectedResult.filename}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download</span>
                  </a>
                </div>

                {protectedResult.lockedWithoutPw && (
                  <div className="pt-2.5 border-t border-emerald-200/70 space-y-2">
                    <div className="text-[11px] font-semibold text-emerald-900 flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>Test unlocking your protected PDF</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="password"
                        value={testPasswordInput}
                        onChange={(e) => setTestPasswordInput(e.target.value)}
                        placeholder="Enter password to verify"
                        className="flex-1 px-3 py-1.5 text-xs bg-white border border-emerald-300 rounded-md focus:outline-none focus:border-emerald-600"
                      />
                      <button
                        type="button"
                        onClick={handleTestVerifyPassword}
                        className="px-3 py-1.5 text-xs font-semibold text-emerald-900 bg-white border border-emerald-300 hover:bg-emerald-100 rounded-md cursor-pointer"
                      >
                        Verify Password
                      </button>
                    </div>
                    {verifyMsg && (
                      <div
                        className={`text-xs font-medium ${
                          verifyMsg.ok ? 'text-emerald-800' : 'text-red-700'
                        }`}
                      >
                        {verifyMsg.text}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right Watermark & Metadata Column */}
          <div className="lg:col-span-5 space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">Diagonal Watermark</h2>
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={enableWatermark}
                    onChange={(e) => setEnableWatermark(e.target.checked)}
                    className="rounded border-slate-300 accent-red-600"
                  />
                  Enable
                </label>
              </div>

              {enableWatermark ? (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Watermark Text
                    </label>
                    <input
                      type="text"
                      value={watermarkText}
                      onChange={(e) => setWatermarkText(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <label className="flex-1 text-xs text-slate-600">
                      Opacity ({Math.round(watermarkOpacity * 100)}%)
                      <input
                        type="range"
                        min={0.08}
                        max={0.5}
                        step={0.02}
                        value={watermarkOpacity}
                        onChange={(e) => setWatermarkOpacity(Number(e.target.value))}
                        className="w-full mt-1 accent-red-600"
                      />
                    </label>
                    <div className="flex items-center gap-1.5 pt-3">
                      {['#DC2626', '#0F172A', '#1D4ED8'].map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setWatermarkColor(c)}
                          className={`w-6 h-6 rounded-full border-2 cursor-pointer ${
                            watermarkColor === c ? 'border-slate-900 scale-110' : 'border-slate-200'
                          }`}
                          style={{ backgroundColor: c }}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  Optionally stamp a diagonal watermark across every page before encrypting.
                </p>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">Document Metadata</h2>
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={stripMetadata}
                    onChange={(e) => setStripMetadata(e.target.checked)}
                    className="rounded border-slate-300 accent-red-600"
                  />
                  Strip all metadata
                </label>
              </div>

              {!stripMetadata && (
                <div className="space-y-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Title
                    </label>
                    <input
                      type="text"
                      value={metaTitle}
                      onChange={(e) => setMetaTitle(e.target.value)}
                      placeholder="Document title"
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Author
                    </label>
                    <input
                      type="text"
                      value={metaAuthor}
                      onChange={(e) => setMetaAuthor(e.target.value)}
                      placeholder="Author name"
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex items-start gap-3 text-xs text-slate-600 leading-relaxed">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                All cryptographic operations execute locally in your browser using Standard PDF
                RC4 128-bit security handlers. Neither your file nor your password is ever
                transmitted to a server.
              </span>
            </div>
          </div>
        </form>
      )}
    </div>
  );
};
