"use client";
// Uygulama modu (Dock'a Ekle / Uygulamayı yükle / Ana Ekrana Ekle) algılama. Tarayıcı sekmesinde false.
import { useSyncExternalStore } from "react";

const QUERIES = ["(display-mode: standalone)", "(display-mode: window-controls-overlay)"];

export function isAppMode(): boolean {
  if (typeof window === "undefined") return false;
  return QUERIES.some((q) => window.matchMedia(q).matches) || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

const subscribe = (cb: () => void) => {
  const mqs = QUERIES.map((q) => window.matchMedia(q));
  mqs.forEach((m) => m.addEventListener("change", cb));
  return () => mqs.forEach((m) => m.removeEventListener("change", cb));
};

export function useAppMode(): boolean {
  return useSyncExternalStore(subscribe, isAppMode, () => false);
}

/** <html data-app="1"> yalnızca uygulama modunda: tüm uygulama-modu CSS'i buna bağlı. */
export function syncAppAttr(on: boolean) {
  if (on) document.documentElement.dataset.app = "1";
  else delete document.documentElement.dataset.app;
}

const WIN_KEY = "calc_win";
const DEFAULT_WIN = { w: 360, h: 620 };

/** Uygulama penceresi: ilk açılışta ~360x620; kullanıcı boyutu değiştirirse hatırlanır ve sonraki açılışta o boyut kullanılır. */
export function setupWindowSize(): () => void {
  if (typeof window.resizeTo !== "function" || window.matchMedia("(pointer: coarse)").matches) return () => {};
  let want = DEFAULT_WIN;
  try {
    const s = JSON.parse(localStorage.getItem(WIN_KEY) ?? "null");
    if (s && s.w >= 240 && s.h >= 360 && s.w <= 4000 && s.h <= 4000) want = { w: s.w, h: s.h };
  } catch {}
  if (Math.abs(window.outerWidth - want.w) > 2 || Math.abs(window.outerHeight - want.h) > 2) {
    try { window.resizeTo(want.w, want.h); } catch {}
  }
  let timer: ReturnType<typeof setTimeout>;
  const save = () => {
    clearTimeout(timer);
    timer = setTimeout(() => { try { localStorage.setItem(WIN_KEY, JSON.stringify({ w: window.outerWidth, h: window.outerHeight })); } catch {} }, 500);
  };
  window.addEventListener("resize", save);
  return () => { clearTimeout(timer); window.removeEventListener("resize", save); };
}
