import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Loading, Modal } from '@/components/ui';
import { eventCode } from '@/lib/app';

/** Reads QR codes from the camera. Frames are analysed on the phone and never sent anywhere. */
export default function Scanner({ onCode, onClose }: { onCode(slug: string): void; onClose(): void }) {
  const { t } = useTranslation(), video = useRef<HTMLVideoElement>(null), [state, setState] = useState<'wait' | 'on' | 'denied'>('wait'), [wrong, setWrong] = useState(false), found = useRef(onCode);
  found.current = onCode;
  useEffect(() => {
    let off = false, timer = 0, stream: MediaStream | undefined;
    void (async () => {
      try {
        const [{ default: jsQR }, s] = await Promise.all([import('jsqr'), navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })]);
        stream = s;
        const v = video.current;
        if (off || !v) return s.getTracks().forEach((x) => x.stop());
        v.srcObject = s;
        await v.play();
        setState('on');
        const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })!;
        const look = () => {
          if (off) return;
          if (v.videoWidth) {
            const k = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight));
            c.width = v.videoWidth * k; c.height = v.videoHeight * k;
            g.drawImage(v, 0, 0, c.width, c.height);
            const text = jsQR(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height)?.data; // light-on-dark codes are read too
            const slug = text && (/\/event\//.test(text) ? eventCode(text) : null);
            if (slug) { navigator.vibrate?.(60); return found.current(slug); }
            if (text) setWrong(true);
          }
          timer = window.setTimeout(look, 150);
        };
        look();
      } catch { if (!off) setState('denied'); }
    })();
    return () => { off = true; clearTimeout(timer); stream?.getTracks().forEach((x) => x.stop()); };
  }, []);
  return <Modal open onClose={onClose} title={t('z.scan')}>{state === 'denied' ? <p role="alert" className="text-warn">{t('z.denied')}</p> : <><div className="relative aspect-square overflow-hidden rounded-2xl bg-black"><video ref={video} playsInline muted className="size-full object-cover" /><span aria-hidden className="absolute inset-[16%] rounded-3xl border-4 border-white/80" />{state === 'wait' && <Loading className="absolute inset-0" />}</div><p role="status" className={wrong ? 'mt-4 text-warn' : 'mt-4 text-mute'}>{t(wrong ? 'z.wrong' : 'z.scanD')}</p></>}</Modal>;
}
