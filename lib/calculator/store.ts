"use client";
// Hesap makinesi küresel durumu (tarayıcıda, sunucu yok). Kalıcı (localStorage): mod `calc_mode`, taşıma farkı `calc_pos`,
// geçmiş/hafıza/açı `calc_data`, tema `calc_theme`.
import { useSyncExternalStore } from "react";
import { initialCalc, press, pickHistory, HISTORY_MAX, type CalcState, type HistoryItem, type Mode, type Pos } from "./state";

export type CalcSnap = { ready: boolean; open: boolean; mode: Mode; calc: CalcState; moveMode: boolean; pos: Pos | null };

const MODE_KEY = "calc_mode";
const POS_KEY = "calc_pos";
const DATA_KEY = "calc_data";

let snap: CalcSnap = { ready: false, open: false, mode: "basic", calc: initialCalc(), moveMode: false, pos: null };
const listeners = new Set<() => void>();
const set = (patch: Partial<CalcSnap>) => { snap = { ...snap, ...patch }; listeners.forEach((l) => l()); };
const SERVER: CalcSnap = snap;

export function useCalculator(): CalcSnap {
  return useSyncExternalStore((cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; }, () => snap, () => SERVER);
}
export const getCalculator = () => snap;

const save = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch {} };

/** İstemcide bir kez: kayıtlı mod, konum, geçmiş, hafıza ve açıyı oku; hesap makinesi açık başlar. */
export function initCalculator() {
  if (snap.ready) return;
  let mode: Mode = "basic";
  let pos: Pos | null = null;
  let calc = initialCalc();
  try {
    if (localStorage.getItem(MODE_KEY) === "scientific") mode = "scientific";
    const p = JSON.parse(localStorage.getItem(POS_KEY) ?? "null");
    if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) pos = { x: p.x, y: p.y };
    const d = JSON.parse(localStorage.getItem(DATA_KEY) ?? "null");
    if (d) {
      const history = Array.isArray(d.history)
        ? d.history.filter((h: HistoryItem) => h && typeof h.expr === "string" && typeof h.result === "string").slice(0, HISTORY_MAX)
        : [];
      calc = { ...calc, history, memory: Number.isFinite(d.memory) ? d.memory : 0, angle: d.angle === "rad" ? "rad" : "deg" };
    }
  } catch {}
  set({ ready: true, open: true, mode, pos, calc });
}

const persistData = (c: CalcState) => save(DATA_KEY, JSON.stringify({ history: c.history, memory: c.memory, angle: c.angle }));
const setCalc = (calc: CalcState) => {
  const old = snap.calc;
  set({ calc });
  if (calc.history !== old.history || calc.memory !== old.memory || calc.angle !== old.angle) persistData(calc);
};

// Açılışta odak panele gider (tek seferlik istek).
let focusPending = false;
let returnFocus: HTMLElement | null = null;
export const consumeFocusRequest = () => { const v = focusPending; focusPending = false; return v; };
export const takeReturnFocus = () => { const el = returnFocus; returnFocus = null; return el; };
export function openCalculator() {
  focusPending = true;
  returnFocus = (typeof document !== "undefined" ? document.activeElement : null) as HTMLElement | null;
  set({ open: true });
}
export const closeCalculator = () => set({ open: false, moveMode: false });
export const toggleCalculator = () => (snap.open ? closeCalculator() : openCalculator());

export function setMode(mode: Mode) { save(MODE_KEY, mode); set({ mode }); }
export function setPos(pos: Pos, persist = true) {
  if (persist) save(POS_KEY, JSON.stringify(pos));
  set({ pos });
}
export const setMoveMode = (moveMode: boolean) => set({ moveMode });
export const pressKey = (key: string) => setCalc(press(snap.calc, key));
export const pickFromHistory = (item: HistoryItem) => setCalc(pickHistory(snap.calc, item));
