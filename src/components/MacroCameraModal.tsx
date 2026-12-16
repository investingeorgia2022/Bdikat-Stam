import React, { useEffect, useRef, useState } from 'react';
import { Camera, Upload, X, AlertCircle, Smartphone } from 'lucide-react';
import type { Language } from '../types/stam';
import { ACCEPTED_IMAGE_MIME, type ImageSourceKind } from '../engine/imageLoader';
import { TRANSLATIONS } from '../i18n/translations';

interface MacroCameraModalProps {
  lang: Language;
  onCaptureCanvas: (canvas: HTMLCanvasElement) => void;
  onSelectFile: (file: File, source: ImageSourceKind) => void;
  onClose: () => void;
}

export const MacroCameraModal: React.FC<MacroCameraModalProps> = ({
  lang,
  onCaptureCanvas,
  onSelectFile,
  onClose,
}) => {
  const t = TRANSLATIONS[lang];
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let mounted = true;

    async function startCamera() {
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        if (mounted) {
          setError(
            lang === 'ka'
              ? 'პირდაპირი ვიდეო ნაკადი ამ ბრაუზერში/ფრეიმში ხელმიუწვდომელია. გამოიყენეთ ტელეფონის კამერა ან ატვირთეთ ფოტო ქვემოთ.'
              : lang === 'he'
                ? 'זרם מצלמה חי אינו זמין בדפדפן או במסגרת זו. השתמש במצלמת המכשיר או העלה תמונה למטה.'
                : 'Live video stream is unavailable in this browser or preview frame. Use Device Camera or Upload Photo below.'
          );
        }
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });
        if (!mounted) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
          setReady(true);
        }
      } catch (err: unknown) {
        if (mounted) {
          setError(
            err instanceof Error
              ? err.message
              : 'Camera access unavailable in this browser session.'
          );
        }
      }
    }

    startCamera();
    return () => {
      mounted = false;
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, [lang]);

  const handleCapture = () => {
    const video = videoRef.current;
    if (!video || !ready) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    streamRef.current?.getTracks().forEach((track) => track.stop());
    onCaptureCanvas(canvas);
    onClose();
  };

  const handleNativeFileChange = (
    e: React.ChangeEvent<HTMLInputElement>,
    source: ImageSourceKind
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    onSelectFile(file, source);
    e.target.value = '';
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-2xl max-h-[85dvh] sm:max-h-[90dvh] flex flex-col rounded-xl surface-panel overflow-hidden shadow-2xl">
        {/* Sticky Header */}
        <div className="shrink-0 flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-[#9A7132]/20 dark:border-[#D4AF6A]/18">
          <div className="flex items-center gap-2 min-w-0">
            <Camera className="w-4 h-4 text-[#9A7132] dark:text-[#D4AF6A] shrink-0" />
            <h2 className="text-sm font-semibold text-[#1C1917] dark:text-[#F8F5EE] leading-snug">
              {lang === 'ka'
                ? 'მაკრო-სექციის კამერა (5–7 ხაზი კადრში)'
                : lang === 'he'
                  ? 'צילום מאקרו מודרך (5–7 שורות בפריים)'
                  : 'Guided Macro-Section Capture (5–7 Lines per Frame)'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close camera modal"
            className="p-1.5 rounded-md hover:bg-black/5 dark:hover:bg-white/10 text-[#57534E] dark:text-[#94A3B8] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3">
          {error ? (
            <div className="p-5 rounded-lg border border-amber-500/30 bg-amber-500/10 text-center space-y-3">
              <AlertCircle className="w-8 h-8 text-amber-500 mx-auto" />
              <div className="text-xs text-[#1C1917] dark:text-[#F8F5EE] leading-relaxed max-w-md mx-auto">
                {error}
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <label className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-md bg-[#9A7132] dark:bg-[#D4AF6A] text-white dark:text-[#090C12] text-xs font-semibold cursor-pointer hover:opacity-90">
                  <Smartphone className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.studio.nativeCameraBtn}</span>
                  <input
                    type="file"
                    accept={ACCEPTED_IMAGE_MIME}
                    capture="environment"
                    onChange={(e) => handleNativeFileChange(e, 'camera')}
                    className="sr-only"
                  />
                </label>

                <label className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-md border border-[#9A7132]/40 dark:border-[#D4AF6A]/40 text-[#9A7132] dark:text-[#E8C98A] text-xs font-semibold cursor-pointer hover:bg-[#D4AF6A]/10">
                  <Upload className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.studio.uploadParchment} (JPEG/PNG/WebP)</span>
                  <input
                    type="file"
                    accept={ACCEPTED_IMAGE_MIME}
                    onChange={(e) => handleNativeFileChange(e, 'upload')}
                    className="sr-only"
                  />
                </label>
              </div>
            </div>
          ) : (
            <div className="relative aspect-video rounded-lg overflow-hidden bg-black border border-[#D4AF6A]/30">
              <video
                ref={videoRef}
                playsInline
                muted
                className="w-full h-full object-cover"
              />
              {/* 6-Line Macro Framing Guide Overlay */}
              <div className="pointer-events-none absolute inset-4 sm:inset-6 border-2 border-[#D4AF6A]/80 rounded-md flex flex-col justify-between py-2 sm:py-3 px-3 sm:px-4">
                {[1, 2, 3, 4, 5, 6].map((line) => (
                  <div
                    key={line}
                    className="border-b border-dashed border-[#D4AF6A]/45 flex justify-end"
                  >
                    <span className="text-[10px] font-mono-tabular text-[#E8C98A] bg-black/50 px-1 rounded-xs">
                      L{line}
                    </span>
                  </div>
                ))}
              </div>
              <div className="absolute bottom-2 left-2 right-2 flex justify-center pointer-events-none">
                <div className="px-3 py-1 rounded bg-black/80 text-[11px] text-[#F8F5EE] text-center leading-snug max-w-full">
                  Keep 5–7 lines parallel inside the gold frame · Disable flash to avoid ink glare
                </div>
              </div>
            </div>
          )}

          {/* Always-available native rear camera shortcut for mobile high-res macro photos */}
          {!error && (
            <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-black/[0.03] dark:bg-white/[0.03] border border-black/10 dark:border-white/10 text-[11px]">
              <span className="text-[#57534E] dark:text-[#94A3B8]">
                {lang === 'ka'
                  ? 'უფრო მაღალი მეგაპიქსელისთვის გამოიყენეთ ტელეფონის კამერა:'
                  : lang === 'he'
                    ? 'לרזולוציה מלאה יותר ניתן לצלם ישירות במצלמת המכשיר:'
                    : 'For full native megapixel focus on phones, use direct camera capture:'}
              </span>
              <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-[#9A7132]/40 dark:border-[#D4AF6A]/40 text-[#9A7132] dark:text-[#E8C98A] font-medium cursor-pointer hover:bg-[#D4AF6A]/10 shrink-0">
                <Smartphone className="w-3.5 h-3.5" />
                <span>{t.studio.nativeCameraBtn}</span>
                <input
                  type="file"
                  accept={ACCEPTED_IMAGE_MIME}
                  capture="environment"
                  onChange={(e) => handleNativeFileChange(e, 'camera')}
                  className="sr-only"
                />
              </label>
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="shrink-0 flex flex-wrap items-center justify-end gap-2 px-4 sm:px-5 py-3 border-t border-black/8 dark:border-white/8 bg-black/[0.02] dark:bg-white/[0.02]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-md border border-black/10 dark:border-white/10 text-xs font-medium text-[#57534E] dark:text-[#94A3B8]"
          >
            {t.childTest.close}
          </button>
          {!error && (
            <button
              type="button"
              onClick={handleCapture}
              disabled={!ready}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#9A7132] dark:bg-[#D4AF6A] text-white dark:text-[#090C12] text-xs font-semibold disabled:opacity-50"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>Capture Frame</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
