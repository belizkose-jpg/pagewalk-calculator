// Hesap makinesi motoru: güvenli ifade ayrıştırıcı (eval/Function YOK). Tamamen tarayıcıda, hiçbir ağ isteği yok.
// Dil: sayılar, + − × ÷ ^ ! %, ( ), π, e, sin cos tan asin acos atan log ln √ ∛ ve "1.5E3" biçimli bilimsel sayı.
export type Angle = "deg" | "rad";
export class CalcError extends Error {}

const FUNCS = ["asin", "acos", "atan", "sin", "cos", "tan", "log", "ln", "√", "∛"] as const;
type Fn = (typeof FUNCS)[number];

type Tok = { k: "num"; v: number } | { k: "op"; v: string } | { k: "fn"; v: Fn } | { k: "const"; v: number };

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) { i++; continue; }
    const num = /^(?:\d+\.?\d*|\.\d+)(?:E[+\-−]?\d+)?/.exec(src.slice(i));
    if (num) { out.push({ k: "num", v: Number(num[0].replace("−", "-")) }); i += num[0].length; continue; }
    if (ch === "π") { out.push({ k: "const", v: Math.PI }); i++; continue; }
    const fn = FUNCS.find((f) => src.startsWith(f, i));
    if (fn) { out.push({ k: "fn", v: fn }); i += fn.length; continue; }
    if (ch === "e") { out.push({ k: "const", v: Math.E }); i++; continue; }
    const op = ch === "−" || ch === "–" ? "-" : ch === "×" || ch === "*" ? "*" : ch === "÷" || ch === "/" ? "/" : ch;
    if ("+-*/^()!%".includes(op)) { out.push({ k: "op", v: op }); i++; continue; }
    throw new CalcError("char");
  }
  return out;
}

/** Sonuçtaki kayan nokta artığını at: 12 anlamlı basamak. */
export const clean = (x: number) => (Number.isFinite(x) ? Number(x.toPrecision(12)) : x);

function factorial(n: number): number {
  if (!Number.isInteger(n) || n < 0 || n > 170) throw new CalcError("fact");
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
}

function applyFn(f: Fn, x: number, angle: Angle): number {
  const toRad = (v: number) => (angle === "deg" ? (v * Math.PI) / 180 : v);
  const fromRad = (v: number) => (angle === "deg" ? (v * 180) / Math.PI : v);
  const tiny = (v: number) => (Math.abs(v) < 1e-14 ? 0 : v);
  switch (f) {
    case "sin": return tiny(Math.sin(toRad(x)));
    case "cos": return tiny(Math.cos(toRad(x)));
    case "tan": {
      if (angle === "deg" && Math.abs(x % 180) === 90) throw new CalcError("tan");
      const c = Math.cos(toRad(x));
      if (Math.abs(c) < 1e-14) throw new CalcError("tan");
      return tiny(Math.sin(toRad(x)) / c);
    }
    case "asin": if (x < -1 || x > 1) throw new CalcError("domain"); return fromRad(Math.asin(x));
    case "acos": if (x < -1 || x > 1) throw new CalcError("domain"); return fromRad(Math.acos(x));
    case "atan": return fromRad(Math.atan(x));
    case "log": if (x <= 0) throw new CalcError("domain"); return Math.log10(x);
    case "ln": if (x <= 0) throw new CalcError("domain"); return Math.log(x);
    case "√": if (x < 0) throw new CalcError("domain"); return Math.sqrt(x);
    case "∛": return Math.cbrt(x);
  }
}

/** Açık kalan parantezleri kapatır ("sin(30" → "sin(30)"). */
export function autoClose(expr: string): string {
  let depth = 0;
  for (const ch of expr) { if (ch === "(") depth++; else if (ch === ")" && depth > 0) depth--; }
  return expr + ")".repeat(depth);
}

type V = { v: number; pct?: boolean };

/** İfadeyi hesaplar. Geçersiz/tanımsız ise CalcError fırlatır (çağıran "Hata" gösterir). */
export function evaluate(expr: string, angle: Angle = "deg"): number {
  const toks = tokenize(autoClose(expr));
  if (!toks.length) throw new CalcError("empty");
  let p = 0;
  const peek = () => toks[p];
  const isOp = (v: string) => peek()?.k === "op" && (peek() as { v: string }).v === v;
  const startsPrimary = () => { const t = peek(); return !!t && (t.k === "num" || t.k === "const" || t.k === "fn" || (t.k === "op" && t.v === "(")); };

  function sum(): V {
    let a = term();
    while (isOp("+") || isOp("-")) {
      const sign = (toks[p++] as { v: string }).v;
      const b = term();
      const bv = b.pct ? (a.v * b.v) : b.v; // 200 + 10% = 220
      a = { v: sign === "+" ? a.v + bv : a.v - bv };
    }
    return a;
  }
  function term(): V {
    let a = unary();
    for (;;) {
      if (isOp("*") || isOp("/")) {
        const o = (toks[p++] as { v: string }).v;
        const b = unary();
        if (o === "/" && b.v === 0) throw new CalcError("div0");
        a = { v: o === "*" ? a.v * b.v : a.v / b.v };
      } else if (startsPrimary()) { // 2π, 2(3+4), 3sin(30): örtük çarpma
        a = { v: a.v * unary().v };
      } else return a;
    }
  }
  function unary(): V {
    if (isOp("-")) { p++; return { v: -unary().v }; }
    if (isOp("+")) { p++; return unary(); }
    return power();
  }
  function power(): V {
    const base = postfix();
    if (isOp("^")) {
      p++;
      const e = unary().v;
      if (base.v === 0 && e < 0) throw new CalcError("div0");
      const r = Math.pow(base.v, e);
      if (!Number.isFinite(r)) throw new CalcError("domain");
      return { v: r };
    }
    return base;
  }
  function postfix(): V {
    let a = primary();
    for (;;) {
      if (isOp("!")) { p++; a = { v: factorial(a.v) }; }
      else if (isOp("%")) { p++; a = { v: a.v / 100, pct: true }; }
      else return a;
    }
  }
  function primary(): V {
    const t = toks[p++];
    if (!t) throw new CalcError("syntax");
    if (t.k === "num" || t.k === "const") return { v: t.v };
    if (t.k === "fn") {
      // "√(16)" ve "√16" ikisi de olur
      const arg = isOp("(") ? primary().v : (t.v === "√" || t.v === "∛" ? postfix().v : (() => { throw new CalcError("syntax"); })());
      return { v: applyFn(t.v, arg, angle) };
    }
    if (t.k === "op" && t.v === "(") {
      const v = sum();
      if (!isOp(")")) throw new CalcError("syntax");
      p++;
      return { v: v.v };
    }
    throw new CalcError("syntax");
  }

  const r = sum();
  if (p !== toks.length) throw new CalcError("syntax");
  const out = clean(r.v);
  if (!Number.isFinite(out)) throw new CalcError("domain");
  return out;
}

/** Güvenli hesap: hata olursa null. */
export function tryEvaluate(expr: string, angle: Angle = "deg"): number | null {
  try { return evaluate(expr, angle); } catch { return null; }
}

/** Sayıyı ekranda gösterilecek metne çevirir: en çok 12 anlamlı basamak, çok büyük/küçükte bilimsel (1.5E15). Eksi işareti "−". */
export function formatNumber(x: number): string {
  if (!Number.isFinite(x)) return "Hata";
  const v = clean(x);
  if (v === 0) return "0";
  const abs = Math.abs(v);
  let s: string;
  if (abs >= 1e12 || abs < 1e-6) {
    const [m, e] = v.toExponential(11).split("e");
    const mant = m.includes(".") ? m.replace(/0+$/, "").replace(/\.$/, "") : m;
    s = `${mant}E${Number(e)}`;
  } else s = String(v);
  return s.replace("-", "−");
}
