import React, { useState } from 'react';
import { Download, MonitorDown, Smartphone, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        title="Install PDFPro as a standalone app"
        className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
      >
        <Download className="w-3.5 h-3.5 text-red-600" />
        <span className="hidden sm:inline">Install App</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-title"
        >
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                {isIOS ? (
                  <Smartphone className="w-4 h-4 text-red-600" />
                ) : (
                  <MonitorDown className="w-4 h-4 text-red-600" />
                )}
                <h2 id="pwa-install-title" className="font-display text-base font-semibold">
                  {isIOS ? 'Install PDFPro on iPhone / iPad' : 'Download & Install PDFPro'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install instructions"
                className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2 text-xs text-slate-600 list-decimal pl-4 leading-relaxed">
                <li>
                  Tap the <span className="font-semibold text-slate-900">Share</span> button in
                  Safari&apos;s toolbar.
                </li>
                <li>
                  Scroll down and tap{' '}
                  <span className="font-semibold text-slate-900">Add to Home Screen</span>.
                </li>
                <li>
                  Tap <span className="font-semibold text-slate-900">Add</span> to launch PDFPro
                  offline anytime as a standalone app.
                </li>
              </ol>
            ) : (
              <div className="space-y-2.5 text-xs text-slate-600 leading-relaxed">
                <p>
                  PDFPro works completely offline once installed on your computer or phone. To
                  install:
                </p>
                <ol className="space-y-1.5 list-decimal pl-4">
                  <li>
                    Open PDFPro in a standalone browser tab (not inside an embedded preview frame).
                  </li>
                  <li>
                    Click the <span className="font-semibold text-slate-900">Install</span> icon in
                    Chrome or Edge&apos;s address bar, or open the browser menu and choose{' '}
                    <span className="font-semibold text-slate-900">Install PDFPro</span>.
                  </li>
                </ol>
              </div>
            )}

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
              >
                Got It
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white shadow-lg border border-slate-700">
      <span className="h-2 w-2 rounded-full bg-amber-400" />
      Offline Mode — PDFPro is running locally on your device.
    </div>
  );
};
