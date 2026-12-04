// Hesap makinesi durumu ve tuş mantığı (saf fonksiyonlar; React/tarayıcı yok → scripts/test-calculator.ts ile test edilir).
import { CalcError, evaluate, formatNumber, tryEvaluate, type Angle } from "./engine";

export type Mode = "basic" | "scientific";
export type HistoryItem = { expr: string; result: string };
export type CalcState = {
  expr: string;          // yazılan ifade (görünen biçim: − × ÷)
  result: string | null; // "=" sonrası sonuç metni; null = henüz hesaplanmadı
  error: boolean;
  angle: Angle;
  second: boolean;       // 2nd düğmesi
  memory: number;
  history: HistoryItem[]; // en yeni başta, en çok HISTORY_MAX
};
export const HISTORY_MAX = 10;
export const initialCalc = (): CalcState => ({ expr: "", result: null, error: false, angle: "deg", second: false, memory: 0, history: [] });

const OPS = ["+", "−", "×", "÷", "^"];
const NUM_TAIL = /(?:\d+\.?\d*(?:E[+−]?\d+)?|\.\d+|π|e)$/;
const endsOperand = (s: string) => /[\d.π e)!%]$/.test(s) && s !== "";
const lastOf = (s: string) => s[s.length - 1] ?? "";

/** Ekranda gösterilecek büyük sayı: sonuç varsa o; yoksa ifadenin canlı değeri; olmazsa son sayı; boşsa 0. */
export function displayValue(s: CalcState): string {
  if (s.error) return "Hata";
  if (s.result !== null) return s.result;
  if (!s.expr) return "0";
  const v = tryEvaluate(s.expr, s.angle);
  if (v !== null && /[+−×÷^!%(]|sin|cos|tan|log|ln|√|∛/.test(s.expr)) return formatNumber(v);
  const nums = s.expr.match(/\d+\.?\d*(?:E[+−]?\d+)?|\.\d+/g); // eksik ifadede ("2+") son yazılan sayı
  if (nums) return nums[nums.length - 1];
  return v !== null ? formatNumber(v) : "0";
}

/** Geçerli sayısal değer (hafıza işlemleri için). */
export function currentValue(s: CalcState): number | null {
  if (s.error) return null;
  if (s.result !== null) return tryEvaluate(s.result, s.angle);
  return s.expr ? tryEvaluate(s.expr, s.angle) : 0;
}

/** Sonuçtan sonra yeni giriş: devam mı (işlem/sonek), yoksa sıfırdan mı. */
function base(s: CalcState, continues: boolean): CalcState {
  if (s.result === null && !s.error) return s;
  const keep = continues && !s.error ? s.result ?? "" : "";
  return { ...s, expr: keep, result: null, error: false };
}

/** Değeri (hafıza/geçmiş) ifadeye ekler: sondaki sayıyı değiştirir, ")" sonrası çarpar. */
export function insertValue(s: CalcState, text: string): CalcState {
  const b = base(s, false);
  const e = b.expr;
  if (!e) return { ...b, expr: text };
  const tail = NUM_TAIL.exec(e);
  if (tail) return { ...b, expr: e.slice(0, e.length - tail[0].length) + text };
  if (lastOf(e) === ")" || lastOf(e) === "!" || lastOf(e) === "%") return { ...b, expr: e + "×" + text };
  return { ...b, expr: e + text };
}

function operator(s: CalcState, op: string): CalcState {
  const b = base(s, true);
  let e = b.expr;
  if (!e) return op === "−" ? { ...b, expr: "−" } : b; // başta sadece eksi (negatif sayı)
  if (OPS.includes(lastOf(e))) {
    if (op === "−" && "×÷^".includes(lastOf(e))) return { ...b, expr: e + "−" }; // 2×−3
    while (e && OPS.includes(lastOf(e))) e = e.slice(0, -1); // son işlem değişir
    return { ...b, expr: e ? e + op : op === "−" ? "−" : "" };
  }
  if (lastOf(e) === "(") return op === "−" ? { ...b, expr: e + "−" } : b;
  return { ...b, expr: e + op };
}

function postfixKey(s: CalcState, text: string): CalcState {
  const b = base(s, true);
  if (!endsOperand(b.expr)) return b;
  return { ...b, expr: b.expr + text };
}

function digit(s: CalcState, d: string): CalcState {
  const b = base(s, false);
  const e = b.expr;
  if (d === ".") {
    const tail = /\d*\.?\d*$/.exec(e)?.[0] ?? "";
    if (tail.includes(".") && !/[πe)]$/.test(e)) return b; // aynı sayıda ikinci nokta olmaz
    if (/[πe)!%]$/.test(e)) return { ...b, expr: e + "×0." };
    return { ...b, expr: e + (tail === "" ? "0." : ".") };
  }
  if (/[πe)!%]$/.test(e)) return { ...b, expr: e + "×" + d }; // π5 → π×5
  if (/(?:^|[^\d.])0$/.test(e) && !/\.\d*$/.test(e)) return { ...b, expr: e.slice(0, -1) + d }; // 05 → 5
  return { ...b, expr: e + d };
}

function sign(s: CalcState): CalcState {
  const b = base(s, true);
  const e = b.expr;
  if (!e) return { ...b, expr: "−" };
  const tail = NUM_TAIL.exec(e);
  if (!tail) return b;
  const at = e.length - tail[0].length;
  const prev = e[at - 1];
  if (prev === "−") {
    const before = e[at - 2];
    if (before === undefined || "×÷^(+−".includes(before)) return { ...b, expr: e.slice(0, at - 1) + e.slice(at) }; // tekli eksiyi kaldır
    return { ...b, expr: e.slice(0, at - 1) + "+" + e.slice(at) }; // 2−5 → 2+5
  }
  if (prev === "+") return { ...b, expr: e.slice(0, at - 1) + "−" + e.slice(at) };
  return { ...b, expr: e.slice(0, at) + "−" + e.slice(at) };
}

function equals(s: CalcState): CalcState {
  if (s.result !== null || s.error || !s.expr) return s;
  try {
    const v = evaluate(s.expr, s.angle);
    const text = formatNumber(v);
    return { ...s, result: text, history: [{ expr: s.expr, result: text }, ...s.history].slice(0, HISTORY_MAX) };
  } catch (err) {
    if (err instanceof CalcError) return { ...s, error: true };
    return { ...s, error: true };
  }
}

function backspace(s: CalcState): CalcState {
  if (s.error) return { ...s, expr: "", result: null, error: false };
  const b = s.result !== null ? { ...s, expr: s.result, result: null } : s;
  let e = b.expr;
  if (!e) return b;
  for (const f of ["asin(", "acos(", "atan(", "sin(", "cos(", "tan(", "log(", "ln(", "√(", "∛("]) {
    if (e.endsWith(f)) return { ...b, expr: e.slice(0, -f.length) };
  }
  e = e.slice(0, -1);
  return { ...b, expr: e };
}

/** Bir tuşa basmanın sonucu. Anahtarlar: 0-9 . + − × ÷ ^ ( ) % ! pi e exp sign ac back eq
 *  sin cos tan asin acos atan log ln pow10 exp_e sqrt cbrt sq cube inv mc mr mplus mminus deg second */
export function press(s: CalcState, key: string): CalcState {
  if (/^\d$/.test(key) || key === ".") return digit(s, key);
  switch (key) {
    case "+": case "−": case "×": case "÷": case "^": return operator(s, key);
    case "(": { const b = base(s, false); return { ...b, expr: b.expr + (endsOperand(b.expr) ? "×(" : "(") }; }
    case ")": {
      const open = (s.expr.match(/\(/g) ?? []).length - (s.expr.match(/\)/g) ?? []).length;
      return s.result === null && open > 0 && endsOperand(s.expr) ? { ...s, expr: s.expr + ")" } : s;
    }
    case "%": return postfixKey(s, "%");
    case "!": return postfixKey(s, "!");
    case "sq": return postfixKey(s, "^2");
    case "cube": return postfixKey(s, "^3");
    case "inv": return postfixKey(s, "^(−1)");
    case "pi": case "e": {
      const t = key === "pi" ? "π" : "e";
      const b = base(s, false);
      return { ...b, expr: b.expr + (endsOperand(b.expr) ? "×" : "") + t };
    }
    case "exp": return /\d$/.test(s.expr) && s.result === null ? { ...s, expr: s.expr + "E" } : s;
    case "sign": return sign(s);
    case "ac": return { ...s, expr: "", result: null, error: false };
    case "back": return backspace(s);
    case "eq": return equals(s);
    case "sin": case "cos": case "tan": case "asin": case "acos": case "atan": case "log": case "ln": {
      const b = base(s, false);
      return { ...b, expr: b.expr + (endsOperand(b.expr) ? "×" : "") + key + "(" };
    }
    case "sqrt": case "cbrt": {
      const b = base(s, false);
      return { ...b, expr: b.expr + (endsOperand(b.expr) ? "×" : "") + (key === "sqrt" ? "√(" : "∛(") };
    }
    case "pow10": case "exp_e": {
      const b = base(s, false);
      return { ...b, expr: b.expr + (endsOperand(b.expr) ? "×" : "") + (key === "pow10" ? "10^(" : "e^(") };
    }
    case "mc": return { ...s, memory: 0 };
    case "mr": return insertValue(s, formatNumber(s.memory));
    case "mplus": case "mminus": {
      const v = currentValue(s);
      if (v === null) return s;
      return { ...s, memory: s.memory + (key === "mplus" ? v : -v) };
    }
    case "deg": return { ...s, angle: s.angle === "deg" ? "rad" : "deg" };
    case "second": return { ...s, second: !s.second };
    default: return s;
  }
}

/** Geçmişten bir sonucu ifadeye ekle. */
export function pickHistory(s: CalcState, item: HistoryItem): CalcState {
  return insertValue(s, item.result);
}

/** Aktif işlem tuşu (ters renk): ifade bir işlemle bitiyorsa o. */
export function activeOp(s: CalcState): string | null {
  if (s.result !== null || s.error) return null;
  const l = lastOf(s.expr);
  return OPS.includes(l) && s.expr.length > 0 ? l : null;
}

/** "AC" mı "C" mi yazsın. */
export const hasInput = (s: CalcState) => s.expr !== "" || s.result !== null || s.error;

/** Sonuç yazısı için punto (px): uzun sayılarda küçülür. */
export function resultFontPx(text: string): number {
  const n = text.length;
  return n <= 7 ? 56 : n <= 9 ? 46 : n <= 11 ? 38 : n <= 13 ? 32 : 26;
}

// ---- Pencere konumu ----
export type Pos = { x: number; y: number };
export type Size = { w: number; h: number };
/** Pencereyi ekran içinde tutar (kenarlardan en az margin kadar içeride). */
export function clampPos(p: Pos, size: Size, view: Size, margin = 8): Pos {
  const maxX = Math.max(margin, view.w - size.w - margin);
  const maxY = Math.max(margin, view.h - size.h - margin);
  return { x: Math.min(maxX, Math.max(margin, p.x)), y: Math.min(maxY, Math.max(margin, p.y)) };
}
export const MOVE_STEP = 12;
export const MOVE_STEP_FAST = 48;

// ---- Klavye ----
export type KeyCtx = { moveMode: boolean; titleFocused: boolean; mode: Mode; hasInput: boolean };
export type KeyAction =
  | { type: "press"; key: string }
  | { type: "move"; dx: number; dy: number }
  | { type: "toggleMove" }
  | { type: "exitMove" }
  | { type: "close" }
  | { type: "toggle" }
  | null;
export type KeyLike = { key: string; code?: string; shiftKey?: boolean; altKey?: boolean; ctrlKey?: boolean; metaKey?: boolean };

const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const WASD: Record<string, [number, number]> = { a: [-1, 0], d: [1, 0], w: [0, -1], s: [0, 1] };
const SCI_KEYS: Record<string, string> = { s: "sin", c: "cos", t: "tan", l: "log", n: "ln", r: "sqrt", p: "pi", e: "e", "!": "!" };
const BASIC_KEYS: Record<string, string> = { "+": "+", "-": "−", "*": "×", "/": "÷", "(": "(", ")": ")", ".": ".", ",": ".", "%": "%", "^": "^", "=": "eq", Enter: "eq", Backspace: "back" };

/** Klavye olayını eyleme çevirir (hesap makinesi odaktayken). */
export function keyToAction(k: KeyLike, ctx: KeyCtx): KeyAction {
  if (k.altKey && k.code === "KeyC") return { type: "toggle" };
  if (k.ctrlKey || k.metaKey || k.altKey) return null; // tarayıcı kısayollarına dokunma
  const moveStep = k.shiftKey ? MOVE_STEP_FAST : MOVE_STEP;
  const lower = k.key.length === 1 ? k.key.toLowerCase() : k.key;
  if (ctx.moveMode) {
    if (k.key === "Escape" || lower === "m") return { type: "exitMove" };
    const d = ARROWS[k.key] ?? WASD[lower];
    return d ? { type: "move", dx: d[0] * moveStep, dy: d[1] * moveStep } : null; // taşıma modunda rakam yazılmaz
  }
  if (ctx.titleFocused) {
    const d = ARROWS[k.key] ?? WASD[lower];
    if (d) return { type: "move", dx: d[0] * moveStep, dy: d[1] * moveStep };
  }
  if (lower === "m") return { type: "toggleMove" };
  if (k.key === "Escape" || k.key === "Delete") {
    if (ctx.hasInput) return { type: "press", key: "ac" };
    return k.key === "Escape" ? { type: "close" } : null;
  }
  if (/^\d$/.test(k.key)) return { type: "press", key: k.key };
  const b = BASIC_KEYS[k.key];
  if (b) return { type: "press", key: b };
  if (ctx.mode === "scientific") {
    if (k.key === "E") return { type: "press", key: "exp" };
    const sci = SCI_KEYS[lower] ?? SCI_KEYS[k.key];
    if (sci) return { type: "press", key: sci };
  }
  return null;
}

// ---- Tuş ızgarasında ok tuşlarıyla gezinme (geometriye göre: her modda görünen düzene uyar) ----
export type NavItem = { id: string; x: number; y: number; w: number; h: number };
export type NavDir = "up" | "down" | "left" | "right";
export const NAV_KEYS: Record<string, NavDir> = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" };
const gapOf = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, Math.max(a0, b0) - Math.min(a1, b1));

/** Ok yönündeki en yakın tuş. Kenara gelince (aday yoksa) aynı tuşta kalır, dönmez. */
export function navigateKey(items: NavItem[], fromId: string, dir: NavDir): string {
  const a = items.find((i) => i.id === fromId);
  if (!a) return items[0]?.id ?? fromId;
  const horiz = dir === "left" || dir === "right";
  let best = fromId, bestScore = Infinity;
  for (const b of items) {
    if (b.id === a.id) continue;
    let primary: number;
    if (dir === "right") primary = b.x - (a.x + a.w);
    else if (dir === "left") primary = a.x - (b.x + b.w);
    else if (dir === "down") primary = b.y - (a.y + a.h);
    else primary = a.y - (b.y + b.h);
    if (primary < -1) continue; // o yönde değil
    const gap = horiz ? gapOf(a.y, a.y + a.h, b.y, b.y + b.h) : gapOf(a.x, a.x + a.w, b.x, b.x + b.w);
    const centre = horiz ? Math.abs(a.y + a.h / 2 - (b.y + b.h / 2)) : Math.abs(a.x + a.w / 2 - (b.x + b.w / 2));
    const score = Math.max(0, primary) + gap * 4 + centre * 0.25;
    if (score < bestScore) { bestScore = score; best = b.id; }
  }
  return best;
}

/** Verilen konuma en yakın tuş (mod değişince odak taşımak için). */
export function nearestKey(items: NavItem[], at: { x: number; y: number }): string | null {
  let best: string | null = null, d = Infinity;
  for (const i of items) {
    const dd = Math.hypot(i.x + i.w / 2 - at.x, i.y + i.h / 2 - at.y);
    if (dd < d) { d = dd; best = i.id; }
  }
  return best;
}

// ---- Bölgeler arası gezinme (durum tabanlı seçim): mod seçici → geçmiş/silme → tuş ızgarası ----
export type ZoneItems = { seg: NavItem[]; disp: NavItem[]; keys: NavItem[] };
const centerY = (items: NavItem[]) => (items[0] ? items[0].y + items[0].h / 2 : 0);
const topRow = (items: NavItem[]) => { const t = Math.min(...items.map((i) => i.y)); return items.filter((i) => Math.abs(i.y - t) < 2); };

/** Seçili öğeden ok yönüne bir adım. ←/→ bölge içinde (mod seçicide modu değiştirir), ↑/↓ bölgeler arasında; sınırda yerinde kalır. */
export function navigateZones(z: ZoneItems, cur: string, dir: NavDir, mode: Mode): { id: string; mode?: Mode } {
  const zone = (["seg", "disp", "keys"] as const).find((n) => z[n].some((i) => i.id === cur));
  if (!zone) return { id: z.keys.find((i) => i.id === "5")?.id ?? z.keys[0]?.id ?? cur };
  const me = z[zone].find((i) => i.id === cur)!;
  const cx = me.x + me.w / 2;
  const enter = (items: NavItem[]) => (items.length ? nearestKey(items, { x: cx, y: centerY(items) }) : null);
  if (dir === "left" || dir === "right") {
    if (zone === "seg") {
      const next: Mode = dir === "right" ? "scientific" : "basic";
      return next === mode ? { id: cur } : { id: `md:${next}`, mode: next };
    }
    if (zone === "disp") {
      const sorted = [...z.disp].sort((a, b) => a.x - b.x);
      const i = sorted.findIndex((s) => s.id === cur) + (dir === "right" ? 1 : -1);
      return { id: sorted[Math.min(sorted.length - 1, Math.max(0, i))].id };
    }
    return { id: navigateKey(z.keys, cur, dir) };
  }
  const down = dir === "down";
  if (zone === "keys") {
    const r = navigateKey(z.keys, cur, dir);
    if (r !== cur || down) return { id: r };
    return { id: enter(z.disp) ?? cur };
  }
  if (zone === "disp") {
    if (down) return { id: enter(topRow(z.keys)) ?? cur };
    return { id: z.seg.find((i) => i.id === `md:${mode}`)?.id ?? cur };
  }
  return down ? { id: enter(z.disp) ?? enter(topRow(z.keys)) ?? cur } : { id: cur };
}
