import React, { useState } from 'react';
import { Calendar, Check, SlidersHorizontal, Trash2, X } from 'lucide-react';
import type { SavedStamp, StampVariant } from '../types/pdf';

export interface StampSpec {
  text: string;
  subText?: string;
  color: string;
  variant: StampVariant;
  rotation: number;
}

interface StampModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectStamp: (stamp: StampSpec) => void;
  savedStamps: SavedStamp[];
  onSaveStamp: (stamp: SavedStamp) => void;
  onDeleteSavedStamp: (id: string) => void;
}

type StampTab = 'templates' | 'design' | 'saved';

const todayShort = () =>
  new Date()
    .toLocaleDateString('en-US', {
      month: 'short',
      day: '2-digit',
      year: 'numeric',
    })
    .toUpperCase();

export const STAMP_TEMPLATES: StampSpec[] = [
  {
    text: 'APPROVED',
    subText: 'AUTHORIZED',
    color: '#15803D',
    variant: 'double',
    rotation: -6,
  },
  {
    text: 'CONFIDENTIAL',
    subText: 'INTERNAL USE ONLY',
    color: '#DC2626',
    variant: 'solid',
    rotation: -4,
  },
  {
    text: 'FINAL',
    subText: 'RELEASE COPY',
    color: '#1D4ED8',
    variant: 'double',
    rotation: 0,
  },
  {
    text: 'PAID',
    subText: 'IN FULL',
    color: '#15803D',
    variant: 'outline',
    rotation: -8,
  },
  {
    text: 'VOID',
    color: '#DC2626',
    variant: 'outline',
    rotation: -10,
  },
  {
    text: 'URGENT',
    subText: 'PRIORITY REVIEW',
    color: '#DC2626',
    variant: 'solid',
    rotation: 0,
  },
  {
    text: 'NOTARIZED',
    subText: 'VERIFIED SEAL',
    color: '#0F172A',
    variant: 'double',
    rotation: 0,
  },
  {
    text: 'DRAFT',
    subText: 'NOT FOR DISTRIBUTION',
    color: '#B45309',
    variant: 'dashed',
    rotation: -5,
  },
  {
    text: 'ORIGINAL',
    color: '#1D4ED8',
    variant: 'outline',
    rotation: 0,
  },
  {
    text: 'RECEIVED',
    subText: 'DATE LOGGED',
    color: '#7C3AED',
    variant: 'dashed',
    rotation: -4,
  },
];

const STAMP_COLORS = [
  { label: 'Emerald', value: '#15803D' },
  { label: 'Crimson', value: '#DC2626' },
  { label: 'Royal Blue', value: '#1D4ED8' },
  { label: 'Amber', value: '#B45309' },
  { label: 'Slate Ink', value: '#0F172A' },
  { label: 'Violet', value: '#7C3AED' },
];

const STAMP_VARIANTS: Array<{ id: StampVariant; label: string }> = [
  { id: 'outline', label: 'Outline' },
  { id: 'double', label: 'Double Frame' },
  { id: 'solid', label: 'Solid Fill' },
  { id: 'dashed', label: 'Dashed' },
];

export const StampPreviewBadge: React.FC<{
  stamp: StampSpec;
  compact?: boolean;
}> = ({ stamp, compact = false }) => {
  const isSolid = stamp.variant === 'solid';
  const isDouble = stamp.variant === 'double';
  const isDashed = stamp.variant === 'dashed';

  return (
    <div
      style={{
        transform: `rotate(${stamp.rotation}deg)`,
        borderColor: stamp.color,
        backgroundColor: isSolid ? stamp.color : `${stamp.color}12`,
        color: isSolid ? '#FFFFFF' : stamp.color,
        borderStyle: isDashed ? 'dashed' : 'solid',
        borderWidth: isDouble ? '2.5px' : '2px',
        boxShadow: isDouble ? `inset 0 0 0 2px #ffffff, inset 0 0 0 3.2px ${stamp.color}` : 'none',
      }}
      className={`inline-flex flex-col items-center justify-center rounded-xs select-none tracking-wider uppercase font-bold ${
        compact ? 'px-3.5 py-1.5 min-w-[118px]' : 'px-6 py-2.5 min-w-[180px]'
      }`}
    >
      <span className={compact ? 'text-xs leading-tight' : 'text-base leading-tight'}>
        {stamp.text || 'STAMP'}
      </span>
      {stamp.subText?.trim() && (
        <span
          className={`font-semibold tracking-widest mt-0.5 ${
            compact ? 'text-[8px]' : 'text-[10px]'
          }`}
          style={{ opacity: isSolid ? 0.92 : 0.85 }}
        >
          {stamp.subText}
        </span>
      )}
    </div>
  );
};

export const StampModal: React.FC<StampModalProps> = ({
  isOpen,
  onClose,
  onSelectStamp,
  savedStamps,
  onSaveStamp,
  onDeleteSavedStamp,
}) => {
  const [tab, setTab] = useState<StampTab>('templates');
  const [stampDateToggle, setStampDateToggle] = useState(true);

  // Custom designer state
  const [customText, setCustomText] = useState('APPROVED');
  const [customSubText, setCustomSubText] = useState(todayShort());
  const [customColor, setCustomColor] = useState('#15803D');
  const [customVariant, setCustomVariant] = useState<StampVariant>('double');
  const [customRotation, setCustomRotation] = useState(-6);
  const [saveForReuse, setSaveForReuse] = useState(true);

  if (!isOpen) return null;

  const handleLoadIntoDesigner = (tpl: StampSpec) => {
    setCustomText(tpl.text);
    setCustomSubText(stampDateToggle ? todayShort() : tpl.subText || '');
    setCustomColor(tpl.color);
    setCustomVariant(tpl.variant);
    setCustomRotation(tpl.rotation);
    setTab('design');
  };

  const handleUseTemplate = (tpl: StampSpec) => {
    const finalSub = stampDateToggle ? todayShort() : tpl.subText;
    onSelectStamp({
      ...tpl,
      subText: finalSub,
    });
    onClose();
  };

  const handleConfirmCustom = () => {
    const cleanText = customText.trim().toUpperCase();
    if (!cleanText) return;
    const cleanSub = customSubText.trim().toUpperCase() || undefined;
    const spec: StampSpec = {
      text: cleanText,
      subText: cleanSub,
      color: customColor,
      variant: customVariant,
      rotation: customRotation,
    };

    if (saveForReuse) {
      onSaveStamp({
        id: `stamp-${crypto.randomUUID().slice(0, 8)}`,
        ...spec,
        createdAt: Date.now(),
      });
    }

    onSelectStamp(spec);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="stamp-modal-title"
    >
      <div className="w-full max-w-2xl bg-white rounded-xl border border-slate-200 shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <h2 id="stamp-modal-title" className="font-display text-lg font-semibold text-slate-900">
            Stamp Studio &amp; Templates
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close stamp studio"
            className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 pt-4">
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'templates', label: 'Stamp Templates' },
                { id: 'design', label: 'Design Custom' },
                { id: 'saved', label: `Saved (${savedStamps.length})` },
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
          {tab === 'templates' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-slate-500">
                  Pick a template to arm the Stamp tool, or customize any template first.
                </span>
                <label className="flex items-center gap-2 font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={stampDateToggle}
                    onChange={(e) => setStampDateToggle(e.target.checked)}
                    className="rounded border-slate-300 accent-red-600"
                  />
                  Stamp with today&apos;s date
                </label>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-h-[340px] overflow-y-auto studio-scroll pr-1">
                {STAMP_TEMPLATES.map((tpl) => {
                  const previewSpec: StampSpec = {
                    ...tpl,
                    subText: stampDateToggle ? todayShort() : tpl.subText,
                  };
                  return (
                    <div
                      key={tpl.text}
                      className="group border border-slate-200 rounded-lg p-3 bg-slate-50/50 hover:border-slate-400 hover:bg-white transition-colors flex flex-col justify-between gap-2.5"
                    >
                      <button
                        type="button"
                        onClick={() => handleUseTemplate(tpl)}
                        className="h-16 flex items-center justify-center cursor-pointer"
                      >
                        <StampPreviewBadge stamp={previewSpec} compact />
                      </button>

                      <div className="flex items-center justify-between pt-2 border-t border-slate-200/70">
                        <button
                          type="button"
                          onClick={() => handleUseTemplate(tpl)}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-600 hover:text-red-700 cursor-pointer"
                        >
                          <Check className="w-3 h-3" />
                          Use
                        </button>
                        <button
                          type="button"
                          onClick={() => handleLoadIntoDesigner(tpl)}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                        >
                          <SlidersHorizontal className="w-3 h-3" />
                          Customize
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'design' && (
            <div className="space-y-4">
              {/* Live preview area */}
              <div className="h-32 border border-slate-200 rounded-lg bg-[repeating-conic-gradient(#f8fafc_0%_25%,#ffffff_0%_50%)] bg-[length:16px_16px] flex items-center justify-center overflow-hidden">
                <StampPreviewBadge
                  stamp={{
                    text: customText.toUpperCase(),
                    subText: customSubText.toUpperCase() || undefined,
                    color: customColor,
                    variant: customVariant,
                    rotation: customRotation,
                  }}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Stamp Label
                  </label>
                  <input
                    type="text"
                    maxLength={24}
                    value={customText}
                    onChange={(e) => setCustomText(e.target.value.toUpperCase())}
                    placeholder="APPROVED"
                    className="w-full px-3 py-2 text-xs font-bold uppercase tracking-wider border border-slate-300 rounded-lg focus:outline-none focus:border-red-600"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-700">
                      Sub-line / Date (optional)
                    </label>
                    <button
                      type="button"
                      onClick={() => setCustomSubText(todayShort())}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-red-600 hover:text-red-700 cursor-pointer"
                    >
                      <Calendar className="w-3 h-3" />
                      Today
                    </button>
                  </div>
                  <input
                    type="text"
                    maxLength={32}
                    value={customSubText}
                    onChange={(e) => setCustomSubText(e.target.value.toUpperCase())}
                    placeholder="e.g. DEC 17, 2026 or BY FINANCE"
                    className="w-full px-3 py-2 text-xs uppercase tracking-wide border border-slate-300 rounded-lg focus:outline-none focus:border-red-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Border Style
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {STAMP_VARIANTS.map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => setCustomVariant(v.id)}
                        className={`px-2.5 py-1.5 text-xs font-semibold rounded-md border transition-colors cursor-pointer ${
                          customVariant === v.id
                            ? 'border-red-600 bg-red-50 text-red-700'
                            : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {v.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-3">
                  <div>
                    <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Ink Color
                    </span>
                    <div className="flex items-center gap-2">
                      {STAMP_COLORS.map((c) => (
                        <button
                          key={c.value}
                          type="button"
                          aria-label={c.label}
                          onClick={() => setCustomColor(c.value)}
                          className={`w-7 h-7 rounded-full border-2 transition-transform cursor-pointer ${
                            customColor === c.value
                              ? 'border-slate-900 scale-110'
                              : 'border-slate-200'
                          }`}
                          style={{ backgroundColor: c.value }}
                        />
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-700 mb-1">
                      <span>Tilt Angle</span>
                      <div className="flex items-center gap-2">
                        <span className="font-mono tabular-nums text-slate-500">
                          {customRotation > 0 ? `+${customRotation}°` : `${customRotation}°`}
                        </span>
                        {customRotation !== 0 && (
                          <button
                            type="button"
                            onClick={() => setCustomRotation(0)}
                            className="text-[11px] font-medium text-red-600 hover:underline cursor-pointer"
                          >
                            Reset
                          </button>
                        )}
                      </div>
                    </div>
                    <input
                      type="range"
                      min={-15}
                      max={15}
                      step={1}
                      value={customRotation}
                      onChange={(e) => setCustomRotation(Number(e.target.value))}
                      className="w-full accent-red-600"
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                <label className="flex items-center gap-2 text-xs font-medium text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={saveForReuse}
                    onChange={(e) => setSaveForReuse(e.target.checked)}
                    className="rounded border-slate-300 accent-red-600"
                  />
                  Save stamp to this browser for reuse
                </label>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={!customText.trim()}
                    onClick={handleConfirmCustom}
                    className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-40 rounded-lg cursor-pointer"
                  >
                    Use Custom Stamp
                  </button>
                </div>
              </div>
            </div>
          )}

          {tab === 'saved' && (
            <div className="space-y-3 max-h-72 overflow-y-auto studio-scroll">
              {savedStamps.length === 0 ? (
                <div className="py-12 text-center text-sm text-slate-500">
                  No saved custom stamps yet. Design a stamp in the Custom tab and save it here for
                  one-click reuse.
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {savedStamps.map((st) => (
                    <div
                      key={st.id}
                      className="border border-slate-200 rounded-lg p-3 bg-white hover:border-slate-400 transition-colors flex flex-col justify-between gap-2"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onSelectStamp({
                            text: st.text,
                            subText: st.subText,
                            color: st.color,
                            variant: st.variant,
                            rotation: st.rotation,
                          });
                          onClose();
                        }}
                        className="h-16 flex items-center justify-center cursor-pointer"
                      >
                        <StampPreviewBadge stamp={st} compact />
                      </button>
                      <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                        <span className="text-[11px] font-medium text-slate-600 truncate">
                          {st.text}
                        </span>
                        <button
                          type="button"
                          onClick={() => onDeleteSavedStamp(st.id)}
                          aria-label={`Delete ${st.text}`}
                          className="p-1 text-slate-400 hover:text-red-600 rounded cursor-pointer"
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
        </div>
      </div>
    </div>
  );
};
