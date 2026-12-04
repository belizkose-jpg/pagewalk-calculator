"use client";
// Hesap makinesi paneli: ekranın ortasında, taşınabilir. Mantık: lib/calculator/*. Tamamen tarayıcıda.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { AnimatePresence, LazyMotion, m } from "motion/react";
import { Delete, History, Move, X } from "lucide-react";
import { t, type TranslationKey } from "@/lib/strings";
import { useAppMode } from "@/lib/appmode";
import {
  activeOp, displayValue, hasInput, keyToAction, navigateZones, nearestKey, NAV_KEYS, resultFontPx, type CalcState, type Mode, type NavItem, type ZoneItems,
} from "@/lib/calculator/state";
import {
  closeCalculator, consumeFocusRequest, pickFromHistory, pressKey, setMode, setMoveMode, setPos, takeReturnFocus, useCalculator,
} from "@/lib/calculator/store";

const loadMax = () => import("motion/react").then((mod) => mod.domMax);
const subscribeMq = (q: string) => (cb: () => void) => { const mq = window.matchMedia(q); mq.addEventListener("change", cb); return () => mq.removeEventListener("change", cb); };
function useMedia(q: string) {
  return useSyncExternalStore(subscribeMq(q), () => window.matchMedia(q).matches, () => false);
}

type KeyDef = { id: string; label: string; aria: TranslationKey; kind: "num" | "fn" | "op" | "sci"; wide?: boolean; span4?: boolean; on?: boolean };
const dirOf = (k: string) => NAV_KEYS[k];
const num = (id: string): KeyDef => ({ id, label: id, aria: "calc.k.dot", kind: "num" });

function basicRows(c: CalcState): KeyDef[] {
  const op = activeOp(c);
  const o = (id: string, label: string, aria: TranslationKey): KeyDef => ({ id, label, aria, kind: "op", on: op === id });
  return [
    { id: "ac", label: hasInput(c) ? "C" : "AC", aria: hasInput(c) ? "calc.k.c" : "calc.k.ac", kind: "fn" },
    { id: "sign", label: "±", aria: "calc.k.sign", kind: "fn" },
    { id: "%", label: "%", aria: "calc.k.percent", kind: "fn" },
    o("÷", "÷", "calc.k.div"),
    num("7"), num("8"), num("9"), o("×", "×", "calc.k.mul"),
    num("4"), num("5"), num("6"), o("−", "−", "calc.k.sub"),
    num("1"), num("2"), num("3"), o("+", "+", "calc.k.add"),
    { ...num("0"), wide: true },
    { id: ".", label: ".", aria: "calc.k.dot", kind: "num" },
    { id: "eq", label: "=", aria: "calc.k.eq", kind: "op" },
  ];
}

function sciRows(c: CalcState): KeyDef[] {
  const two = c.second;
  const op = activeOp(c);
  const f = (id: string, label: string, aria: TranslationKey): KeyDef => ({ id, label, aria, kind: "sci" });
  return [
    { id: "second", label: "2nd", aria: "calc.k.second", kind: "sci", on: two },
    { id: "deg", label: c.angle === "deg" ? "DEG" : "RAD", aria: "calc.angleToggle", kind: "sci" },
    f("(", "(", "calc.k.open"), f(")", ")", "calc.k.close"),
    two ? f("asin", "sin⁻¹", "calc.k.asin") : f("sin", "sin", "calc.k.sin"),
    two ? f("acos", "cos⁻¹", "calc.k.acos") : f("cos", "cos", "calc.k.cos"),
    two ? f("atan", "tan⁻¹", "calc.k.atan") : f("tan", "tan", "calc.k.tan"),
    f("exp", "EXP", "calc.k.exp"),
    two ? f("pow10", "10ˣ", "calc.k.pow10") : f("log", "log", "calc.k.log"),
    two ? f("exp_e", "eˣ", "calc.k.expe") : f("ln", "ln", "calc.k.ln"),
    f("pi", "π", "calc.k.pi"), f("e", "e", "calc.k.e"),
    two ? f("cbrt", "∛", "calc.k.cbrt") : f("sqrt", "√", "calc.k.sqrt"),
    two ? f("cube", "x³", "calc.k.cube") : f("sq", "x²", "calc.k.sq"),
    { ...f("^", "xʸ", "calc.k.pow"), on: op === "^" },
    f("inv", "1/x", "calc.k.inv"),
    { ...f("!", "n!", "calc.k.fact"), span4: true },
  ];
}

const MEM_KEYS: { id: string; label: string; aria: TranslationKey }[] = [
  { id: "mc", label: "MC", aria: "calc.k.mc" }, { id: "mr", label: "MR", aria: "calc.k.mr" },
  { id: "mplus", label: "M+", aria: "calc.k.mplus" }, { id: "mminus", label: "M−", aria: "calc.k.mminus" },
];

function Grip() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden fill="currentColor">
      {[2, 7, 12].flatMap((x) => [4, 10].map((y) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.3" />))}
    </svg>
  );
}

/** Taşıma farkını (ortadan sapma) panel ekran içinde kalacak şekilde sınırla. */
function clampOffset(p: { x: number; y: number }, size: { w: number; h: number }, view: { w: number; h: number }, margin = 8) {
  const mx = Math.max(0, (view.w - size.w) / 2 - margin), my = Math.max(0, (view.h - size.h) / 2 - margin);
  return { x: Math.min(mx, Math.max(-mx, p.x)), y: Math.min(my, Math.max(-my, p.y)) };
}

export default function Panel() {
  const s = useCalculator();
  const { calc, mode, moveMode, pos, open } = s;
  const app = useAppMode();
  const phone = useMedia("(max-width: 640px)") || app; // uygulama modunda taşıma yok, tek sütun düzeni
  const [fit, setFit] = useState(1);
  const reduced = useMedia("(prefers-reduced-motion: reduce)");
  const rootRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLDivElement>(null);
  const [pressed, setPressed] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [histOpen, setHistOpen] = useState(false);
  const [active, setActive] = useState("5"); // seçili öğe (durum tabanlı; tarayıcı odağından bağımsız)
  const [hasFocus, setHasFocus] = useState(false);
  const [box, setBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [titleFocus, setTitleFocus] = useState(false);
  const lastPos = useRef<{ x: number; y: number } | null>(null);
  const drag = useRef<{ dx: number; dy: number } | null>(null);
  const timers = useRef<{ press?: ReturnType<typeof setTimeout>; copy?: ReturnType<typeof setTimeout> }>({});
  const sci = mode === "scientific";

  const size = useCallback(() => ({ w: rootRef.current?.offsetWidth ?? 320, h: rootRef.current?.offsetHeight ?? 520 }), []);
  const view = () => ({ w: window.innerWidth, h: window.innerHeight });
  const clampOff = (p: { x: number; y: number }) => clampOffset(p, size(), view());

  // Gezinme öğeleri: data-nav = kimlik, data-zone = seg (mod seçici) | disp (geçmiş/sil) | keys (tuşlar)
  const navEls = () => Array.from(rootRef.current?.querySelectorAll<HTMLElement>("[data-nav]") ?? []);
  // Panel köşesine göre konum (panelin geçici ölçek animasyonundan etkilenmez)
  const rectOf = (el: HTMLElement): NavItem => {
    const root = rootRef.current!;
    const p = root.getBoundingClientRect(), r = el.getBoundingClientRect();
    const kx = p.width / (root.offsetWidth || 1) || 1, ky = p.height / (root.offsetHeight || 1) || 1;
    return { id: el.dataset.nav!, x: (r.left - p.left) / kx - root.clientLeft + root.scrollLeft, y: (r.top - p.top) / ky - root.clientTop + root.scrollTop, w: r.width / kx, h: r.height / ky };
  };
  const zoneItems = (): ZoneItems => {
    const z: ZoneItems = { seg: [], disp: [], keys: [] };
    for (const el of navEls()) z[el.dataset.zone as keyof ZoneItems]?.push(rectOf(el));
    return z;
  };
  const focusRoot = () => rootRef.current?.focus({ preventScroll: true });

  // Seçili öğenin konumunu ölç (vurgu halkası buraya kayar). Öğe yoksa (mod değişti) en yakın tuşa taşı.
  const measure = useCallback(() => {
    const root = rootRef.current;
    if (!root) return;
    const els = Array.from(root.querySelectorAll<HTMLElement>("[data-nav]"));
    const el = els.find((e) => e.dataset.nav === active);
    if (!el) {
      const keys = els.filter((e) => e.dataset.zone === "keys").map(rectOf);
      setActive((lastPos.current && nearestKey(keys, lastPos.current)) || "5");
      return;
    }
    const r = rectOf(el);
    lastPos.current = { x: r.x + r.w / 2, y: r.y + r.h / 2 };
    setBox((o) => (o && Math.abs(o.x - r.x) < 0.5 && Math.abs(o.y - r.y) < 0.5 && Math.abs(o.w - r.w) < 0.5 && Math.abs(o.h - r.h) < 0.5 ? o : r));
  }, [active]);
  const measureRef = useRef(measure);
  useEffect(() => { measureRef.current = measure; });
  useLayoutEffect(() => { if (open) measure(); }, [open, measure, mode, histOpen, phone, fit]);
  useEffect(() => {
    const root = rootRef.current;
    if (!open || !root) return;
    const ro = new ResizeObserver(measure);
    ro.observe(root);
    return () => ro.disconnect();
  }, [open, measure]);

  // Açılışta panel klavye alanı olarak odaklanır (yalnızca kullanıcı açtıysa; sayfa değişiminde odak çalınmaz)
  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect */
    if (!open) { setHistOpen(false); setTitleFocus(false); setHasFocus(false); setBox(null); return; }
    setActive("5");
    /* eslint-enable react-hooks/set-state-in-effect */
    consumeFocusRequest();
    focusRoot();
    requestAnimationFrame(() => { if (!rootRef.current?.contains(document.activeElement)) focusRoot(); });
  }, [open]);

  // Tek başına çalışan uygulama: sayfada boş yere basınca/pencere odak alınca klavye yine hesap makinesine gitsin
  useEffect(() => {
    if (!open) return;
    const back = () => { const a = document.activeElement; if (!a || a === document.body) focusRoot(); };
    window.addEventListener("focus", back);
    window.addEventListener("pointerup", back);
    return () => { window.removeEventListener("focus", back); window.removeEventListener("pointerup", back); };
  }, [open]);

  // Geçmiş açılınca ilk satıra odak
  useEffect(() => {
    if (histOpen) rootRef.current?.querySelector<HTMLElement>(".calc-hist-item")?.focus();
  }, [histOpen]);

  // Konum: ortada; taşıma farkını ekran içinde tut (boyut/pencere değişince)
  useLayoutEffect(() => {
    if (phone || !pos) return;
    const fix = () => {
      const next = clampOff(pos);
      if (next.x !== pos.x || next.y !== pos.y) setPos(next, false);
    };
    fix();
    const ro = new ResizeObserver(fix);
    if (rootRef.current) ro.observe(rootRef.current);
    window.addEventListener("resize", fix);
    return () => { ro.disconnect(); window.removeEventListener("resize", fix); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phone, pos, size]);

  // Uygulama modu: panel pencereye en-boy oranı korunarak ölçeklenir (taşma/kaydırma yok)
  useLayoutEffect(() => {
    const root = rootRef.current, stage = root?.parentElement;
    if (!app || !open || !root || !stage) return;
    const upd = () => {
      const cs = getComputedStyle(stage);
      const aw = stage.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const ah = stage.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      const w = root.offsetWidth, h = root.offsetHeight;
      if (w > 0 && h > 0 && aw > 0 && ah > 0) { setFit(Math.min(4, Math.max(0.3, Math.min(aw / w, ah / h)))); requestAnimationFrame(() => requestAnimationFrame(() => measureRef.current())); }
    };
    upd();
    const ro = new ResizeObserver(upd);
    ro.observe(root);
    ro.observe(stage);
    window.addEventListener("resize", upd);
    return () => { ro.disconnect(); window.removeEventListener("resize", upd); };
  }, [app, open, mode]);

  useEffect(() => () => { clearTimeout(timers.current.press); clearTimeout(timers.current.copy); }, []);

  const flash = (key: string) => {
    setPressed(key);
    clearTimeout(timers.current.press);
    timers.current.press = setTimeout(() => setPressed(null), 110);
  };
  const press = (key: string) => { flash(key); pressKey(key); };
  const close = () => {
    if (app) return; // uygulama modunda hesap makinesi kapanmaz
    const inside = rootRef.current?.contains(document.activeElement);
    const saved = inside ? takeReturnFocus() : null;
    closeCalculator();
    if (inside) {
      const el = saved && saved !== document.body && saved.isConnected ? saved : document.querySelector<HTMLElement>("[data-calc-trigger]");
      el?.focus?.();
    }
  };
  const moveBy = (dx: number, dy: number) => {
    if (phone) return;
    const cur = pos ?? { x: 0, y: 0 };
    setPos(clampOff({ x: cur.x + dx, y: cur.y + dy }));
  };

  // Seçili öğeye "bas" (Enter/Boşluk ve fare tıklaması aynı yolu kullanır)
  const activate = (id: string) => {
    if (id.startsWith("md:")) setMode(id.slice(3) as Mode);
    else if (id === "hist") setHistOpen((v) => !v);
    else if (id === "back") press("back");
    else press(id);
  };
  const click = (id: string) => { setActive(id); activate(id); focusRoot(); };
  const navigate = (dir: ReturnType<typeof dirOf>) => {
    const r = navigateZones(zoneItems(), active, dir!, mode);
    setActive(r.id);
    if (r.mode) setMode(r.mode);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    e.stopPropagation(); // ders oynatıcısının kısayolları (boşluk, oklar…) tetiklenmesin
    if (histOpen && e.key === "Escape") { e.preventDefault(); setHistOpen(false); setActive("hist"); focusRoot(); return; }
    const target = e.target as HTMLElement;
    const titleFocused = e.target === titleRef.current;
    const isButton = target.tagName === "BUTTON";
    const enter = e.key === "Enter" || e.key === " ";
    const arrow = dirOf(e.key);
    const moving = (moveMode || titleFocused) && !phone;
    const navCtx = target === rootRef.current || !!target.closest("[data-nav]");
    if (!moving) {
      // Geçmiş listesi: ↑/↓/Home/End satırlarda gezer, Enter satırı ekler (düğmenin kendi tıklaması)
      if (target.closest("[data-calc-hist]")) {
        const items = Array.from(rootRef.current?.querySelectorAll<HTMLElement>(".calc-hist-item") ?? []);
        const i = items.indexOf(target);
        if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Home" || e.key === "End") {
          e.preventDefault();
          const n = e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : Math.min(items.length - 1, Math.max(0, i + (e.key === "ArrowDown" ? 1 : -1)));
          items[n]?.focus();
          return;
        }
        if (enter) return;
      }
      if (navCtx) {
        if (arrow) { e.preventDefault(); navigate(arrow); return; }
        if (enter) {
          e.preventDefault();
          // Enter tuş ızgarasındayken hep "=" (hesap makinesi beklentisi); Boşluk seçili tuşa basar. Mod/geçmiş/sil seçiliyken Enter onu çalıştırır.
          const onKey = navEls().find((el) => el.dataset.nav === active)?.dataset.zone === "keys";
          activate(e.key === "Enter" && onKey ? "eq" : active);
          return;
        }
      } else if (arrow) { e.preventDefault(); return; } // panelde başka yerdeyken sayfa kaymasın
      else if (enter && isButton) return; // başlık düğmeleri kendi tıklamasını yapar
    } else if (enter && navCtx) {
      e.preventDefault(); // taşıma modunda tuşa basılmaz
      return;
    }
    const a = keyToAction(e, { moveMode: moveMode && !phone, titleFocused: titleFocused && !phone, mode, hasInput: hasInput(calc) });
    if (!a) return;
    e.preventDefault();
    if (a.type === "press") press(a.key);
    else if (a.type === "move") moveBy(a.dx, a.dy);
    else if (a.type === "toggleMove") { if (!phone) setMoveMode(!moveMode); }
    else if (a.type === "exitMove") setMoveMode(false);
    else if (a.type === "close" || a.type === "toggle") close();
  };

  const onTitleDown = (e: React.PointerEvent) => {
    if (phone || e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
    const cur = pos ?? { x: 0, y: 0 };
    drag.current = { dx: e.clientX - cur.x, dy: e.clientY - cur.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const dragTo = (e: React.PointerEvent, persist: boolean) => {
    if (!drag.current) return;
    setPos(clampOff({ x: e.clientX - drag.current.dx, y: e.clientY - drag.current.dy }), persist);
  };

  const shown = calc.error ? t("calc.error") : displayValue(calc);
  const copy = async () => {
    try { await navigator.clipboard.writeText(displayValue(calc).replace(/−/g, "-")); } catch { return; }
    setCopied(true);
    clearTimeout(timers.current.copy);
    timers.current.copy = setTimeout(() => setCopied(false), 1400);
  };

  const dur = reduced ? 0 : 0.2;
  const rows = sci ? sciRows(calc) : basicRows(calc);
  const keyBtn = (k: KeyDef) => (
    <button
      key={k.id}
      type="button"
      data-k={k.kind}
      data-nav={k.id}
      data-zone="keys"
      data-active={active === k.id ? "true" : undefined}
      tabIndex={-1}
      onClick={() => click(k.id)}
      data-on={k.on ? "1" : undefined}
      data-wide={k.wide ? "1" : undefined}
      data-span={k.span4 ? "4" : undefined}
      data-pressed={pressed === k.id ? "1" : undefined}
      aria-label={k.id === "deg" ? t("calc.angleToggle", { unit: t(calc.angle === "deg" ? "calc.deg" : "calc.rad") }) : /^\d$/.test(k.id) ? k.label : t(k.aria)}
      aria-pressed={k.id === "second" ? calc.second : undefined}
      className="calc-btn"
    >
      {k.label}
    </button>
  );

  const style: React.CSSProperties = app ? ({ "--fit": fit } as React.CSSProperties) : phone || !pos ? {} : { translate: `${pos.x}px ${pos.y}px` };
  const origin = "center";
  const anim = { initial: { opacity: 0, transform: "scale(0.96)" }, animate: { opacity: 1, transform: "scale(1)" }, exit: { opacity: 0, transform: "scale(0.96)" } };

  return (
    <LazyMotion features={loadMax}>
      <AnimatePresence initial={false}>
        {open && (
          <m.div
            key="calc"
            ref={rootRef}
            data-calc-panel
            role="dialog"
            aria-label={t("calc.title")}
            tabIndex={0}
            data-focused={hasFocus ? "true" : "false"}
            onKeyDown={onKeyDown}
            onFocus={() => setHasFocus(true)}
            onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setHasFocus(false); }}
            onClick={(e) => { if (!(e.target as HTMLElement).closest("[data-calc-title], [data-calc-hist], .calc-result")) focusRoot(); }}
            onAnimationComplete={measure}
            onLayoutAnimationComplete={measure}
            {...anim}
            transition={{ duration: dur, ease: "easeOut" }}
            layout={app ? false : "size"}
            className={`calc-panel ${phone ? "calc-phone" : ""} ${sci ? "calc-is-sci" : ""}`}
            style={{ ...style, transformOrigin: origin, willChange: "transform, opacity" }}
          >
            <div
              ref={titleRef}
              data-calc-title
              tabIndex={phone ? undefined : 0}
              aria-label={phone ? undefined : `${t("calc.title")}. ${t("calc.dragHint")}`}
              className="calc-title"
              onFocus={() => setTitleFocus(true)}
              onBlur={() => setTitleFocus(false)}
              onPointerDown={onTitleDown}
              onPointerMove={(e) => dragTo(e, false)}
              onPointerUp={(e) => { dragTo(e, true); drag.current = null; }}
              onPointerCancel={() => { drag.current = null; }}
            >
              <Grip />
              <span className="calc-title-text">{t("calc.title")}</span>
              {!phone && (
                <button type="button" className="calc-mini"  data-on={moveMode ? "1" : undefined} aria-pressed={moveMode} aria-label={t("calc.moveToggle")} title={t("calc.moveToggle")} onClick={() => setMoveMode(!moveMode)}>
                  <Move size={16} aria-hidden />
                </button>
              )}
              <button type="button" className="calc-mini"  aria-label={t("calc.close")} title={t("calc.close")} onClick={close}>
                <X size={16} aria-hidden />
              </button>
            </div>

            <div role="radiogroup" data-calc-seg aria-label={t("calc.modeLabel")} className="calc-seg">
              {(["basic", "scientific"] as Mode[]).map((md) => (
                <button key={md} type="button" role="radio" data-md={md} data-nav={`md:${md}`} data-zone="seg" data-active={active === `md:${md}` ? "true" : undefined} tabIndex={-1} aria-checked={mode === md} onClick={() => click(`md:${md}`)}>
                  {t(md === "basic" ? "calc.modeBasic" : "calc.modeSci")}
                </button>
              ))}
            </div>

            <div className="calc-display">
              <div className="calc-status">
                {sci && <span className="calc-flag">{calc.angle === "deg" ? "DEG" : "RAD"}</span>}
                {calc.memory !== 0 && <span className="calc-flag" role="img" aria-label={t("calc.memory")}>M</span>}
                {!phone && <span className={`calc-flag ${moveMode || titleFocus ? "calc-move" : ""}`} role="status">{t(moveMode || titleFocus ? "calc.moveMode" : "calc.navMode")}</span>}
                <span className="flex-1" />
                {copied && <span role="status">{t("calc.copied")}</span>}
                <button type="button" className="calc-mini" data-nav="hist" data-zone="disp" data-active={active === "hist" ? "true" : undefined} tabIndex={-1} aria-expanded={histOpen} aria-label={t("calc.history")} title={t("calc.history")} onClick={() => click("hist")}>
                  <History size={16} aria-hidden />
                </button>
                <button type="button" className="calc-mini" data-nav="back" data-zone="disp" data-active={active === "back" ? "true" : undefined} tabIndex={-1} aria-label={t("calc.k.back")} title={t("calc.k.back")} onClick={() => click("back")}>
                  <Delete size={16} aria-hidden />
                </button>
              </div>
              <div className="calc-expr" dir="ltr">{(calc.result !== null ? calc.expr + " =" : calc.expr) || " "}</div>
              <button type="button" className="calc-result" style={{ fontSize: resultFontPx(shown) }} onClick={copy} aria-label={`${t("calc.copy")}: ${shown}`} title={t("calc.copy")}>
                <span aria-live="polite">{shown}</span>
              </button>
              {histOpen && (
                <div className="calc-hist" role="list" data-calc-hist>
                  {calc.history.length === 0 && <p className="p-2 text-center text-[13px]" style={{ color: "var(--calc-muted)" }}>{t("calc.historyEmpty")}</p>}
                  {calc.history.map((h, i) => (
                    <button key={i} type="button" role="listitem" className="calc-hist-item" aria-label={t("calc.historyPick", { expr: h.expr, result: h.result })} onClick={() => { pickFromHistory(h); setHistOpen(false); setActive("hist"); focusRoot(); }}>
                      <small>{h.expr} =</small>
                      {h.result}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {sci && (
              <div className="calc-mem" role="group" aria-label={t("calc.memKeys")} aria-describedby="calc-nav-hint">
                {MEM_KEYS.map((k) => keyBtn({ id: k.id, label: k.label, aria: k.aria, kind: "sci" }))}
              </div>
            )}
            <span id="calc-nav-hint" className="sr-only">{t("calc.navHint")}</span>
            <div className="calc-body">
              {sci && <div className="calc-grid" role="group" aria-label={t("calc.sciKeys")} aria-describedby="calc-nav-hint">{rows.map(keyBtn)}</div>}
              <div className="calc-grid" role="group" aria-label={t("calc.keypad")} aria-describedby="calc-nav-hint">{(sci ? basicRows(calc) : rows).map(keyBtn)}</div>
            </div>
            {box && (
              <m.div
                aria-hidden
                className="calc-sel"
                initial={false}
                animate={{ x: box.x - 4.5 - box.w * 0.03, y: box.y - 4.5 - box.h * 0.03, width: box.w + 9 + box.w * 0.06, height: box.h + 9 + box.h * 0.06, opacity: hasFocus ? 1 : 0.3 }}
                transition={reduced ? { duration: 0 } : { type: "spring", stiffness: 500, damping: 35 }}
              />
            )}
          </m.div>
        )}
      </AnimatePresence>
    </LazyMotion>
  );
}


