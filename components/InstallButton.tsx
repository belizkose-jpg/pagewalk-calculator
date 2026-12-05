"use client";
// "Uygulamayı indir": Chrome/Edge'de tarayıcının yükleme penceresini açar; diğer tarayıcılarda kısa adımları gösterir.
// Uygulama modunda (yüklüyken) görünmez.
import { useEffect, useRef, useState } from "react";
import { Download, X } from "lucide-react";
import { t } from "@/lib/strings";

type BIP = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
declare global { interface Window { __bip?: BIP | null } }

function platformHint(): string {
  const ua = navigator.userAgent;
  const ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (ios) return t("install.ios");
  const safari = /Safari/.test(ua) && !/Chrome|Chromium|Edg|OPR|Firefox/.test(ua);
  if (safari) return t("install.safari");
  if (/Firefox/.test(ua)) return t("install.firefox");
  if (/Android/.test(ua)) return t("install.android");
  return t("install.chrome");
}

export default function InstallButton() {
  const [bip, setBip] = useState<BIP | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    /* eslint-disable-next-line react-hooks/set-state-in-effect */
    if (window.__bip) setBip(window.__bip);
    const onBip = (e: Event) => { e.preventDefault(); window.__bip = e as BIP; setBip(e as BIP); };
    const onInstalled = () => { window.__bip = null; setBip(null); setHint(null); setDone(true); };
    window.addEventListener("beforeinstallprompt", onBip);
    window.addEventListener("appinstalled", onInstalled);
    return () => { window.removeEventListener("beforeinstallprompt", onBip); window.removeEventListener("appinstalled", onInstalled); };
  }, []);

  useEffect(() => {
    if (!hint) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setHint(null); };
    const onDown = (e: PointerEvent) => { if (!boxRef.current?.contains(e.target as Node)) setHint(null); };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("pointerdown", onDown); };
  }, [hint]);

  const click = async () => {
    if (bip) {
      await bip.prompt();
      const { outcome } = await bip.userChoice;
      window.__bip = null;
      setBip(null);
      if (outcome === "accepted") setDone(true);
      return;
    }
    setHint((h) => (h ? null : platformHint()));
  };

  if (done) return null;
  return (
    <div className="install" ref={boxRef}>
      <button type="button" className="install-btn" onClick={click} aria-expanded={hint ? true : undefined} aria-controls={hint ? "install-hint" : undefined}>
        <Download size={18} aria-hidden /> {t("install.button")}
      </button>
      {hint && (
        <div id="install-hint" role="dialog" aria-label={t("install.title")} className="install-hint">
          <div className="install-hint-head">
            <strong>{t("install.title")}</strong>
            <button type="button" className="install-x" onClick={() => setHint(null)} aria-label={t("install.close")}><X size={16} aria-hidden /></button>
          </div>
          <p>{hint}</p>
        </div>
      )}
    </div>
  );
}
