// Hesap makinesi testi: `npx tsx scripts/test-calculator.ts` (tarayıcı, ağ ve yapay zekâ gerekmez).
// Motor, tuş mantığı, klavye, taşıma modu, sürükleme sınırı, mod geçişi ve "sayfa değişince açık kalma" (küresel durum) kontrol edilir.
const mem = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
} as Storage;

import { evaluate, formatNumber, tryEvaluate } from "../lib/calculator/engine";
import { clampPos, navigateKey, nearestKey, navigateZones, type NavItem, displayValue, initialCalc, keyToAction, press, activeOp, pickHistory, type CalcState, type KeyCtx } from "../lib/calculator/state";
import { closeCalculator, getCalculator, initCalculator, openCalculator, pressKey, setMode, setMoveMode, setPos, toggleCalculator } from "../lib/calculator/store";

let fails = 0;
const ok = (name: string, cond: boolean, extra = "") => { console.log(`${cond ? "✓" : "✗"} ${name}${extra ? " — " + extra : ""}`); if (!cond) fails++; };
const type = (s: CalcState, keys: string[]) => keys.reduce(press, s);
const calc = (keys: string[], base = initialCalc()) => type(base, [...keys, "eq"]);
const val = (s: CalcState) => (s.error ? "Hata" : s.result);

// --- Hesaplama ---
ok("2+3×4 = 14", val(calc(["2", "+", "3", "×", "4"])) === "14");
ok("(2+3)×4 = 20", val(calc(["(", "2", "+", "3", ")", "×", "4"])) === "20");
ok("sin(30) DEG = 0.5", val(calc(["sin", "3", "0"])) === "0.5");
ok("sin(30) RAD ≠ 0.5", val(calc(["sin", "3", "0"], press(initialCalc(), "deg"))) !== "0.5");
ok("√16 = 4", val(calc(["sqrt", "1", "6"])) === "4");
ok("5! = 120", val(calc(["5", "!"])) === "120");
ok("0.1+0.2 = 0.3", val(calc(["0", ".", "1", "+", "0", ".", "2"])) === "0.3");
ok("1/0 → Hata", val(calc(["1", "÷", "0"])) === "Hata");
ok("√(−1) → Hata", val(calc(["sqrt", "−", "1"])) === "Hata");
ok("(−1)! → Hata, ln(0) → Hata", tryEvaluate("(−1)!") === null && tryEvaluate("ln(0)") === null);
ok("tan(90) DEG → Hata", tryEvaluate("tan(90)", "deg") === null);
ok("cos(90) DEG = 0", evaluate("cos(90)", "deg") === 0);
ok("asin(0.5) DEG = 30", evaluate("asin(0.5)", "deg") === 30);
ok("2^3^2 = 512 (sağdan)", evaluate("2^3^2") === 512);
ok("−2^2 = −4", evaluate("−2^2") === -4);
ok("2π ≈ 6.28318530718", evaluate("2π") === 6.28318530718);
ok("200+10% = 220", evaluate("200+10%") === 220);
ok("50% = 0.5", evaluate("50%") === 0.5);
ok("1.5E3 = 1500", evaluate("1.5E3") === 1500);
ok("log(1000)=3, ln(e)=1", evaluate("log(1000)") === 3 && evaluate("ln(e)") === 1);
ok("kötü ifade çökmez", tryEvaluate("2+*") === null && tryEvaluate("alert(1)") === null && tryEvaluate("))") === null && tryEvaluate("") === null);
ok("açık parantez otomatik kapanır: (2+3", evaluate("(2+3") === 5);
ok("biçim: 1/3 → 12 basamak", formatNumber(1 / 3) === "0.333333333333");
ok("biçim: büyük → bilimsel", formatNumber(1.5e15) === "1.5E15" && formatNumber(123456789012345) === "1.23456789012E14");
ok("biçim: küçük → bilimsel", formatNumber(0.0000001234) === "1.234E−7");
ok("biçim: negatif −", formatNumber(-5) === "−5");
ok("10000000000×10000000000 → bilimsel", val(calc(["1", "0", "0", "0", "0", "0", "0", "0", "0", "0", "0", "×", "1", "0", "0", "0", "0", "0", "0", "0", "0", "0", "0"])) === "1E20");

// --- Girdi mantığı ---
ok("canlı sonuç: 2+3×4 yazılırken 14", displayValue(type(initialCalc(), ["2", "+", "3", "×", "4"])) === "14");
ok("'2+' iken son sayı gösterilir", displayValue(type(initialCalc(), ["2", "+"])) === "2");
ok("boşken 0", displayValue(initialCalc()) === "0");
ok("aktif işlem tuşu", activeOp(type(initialCalc(), ["2", "+"])) === "+" && activeOp(type(initialCalc(), ["2"])) === null);
ok("sonuçtan devam: 2+3= sonra ×4 = 20", val(type(calc(["2", "+", "3"]), ["×", "4", "eq"])) === "20");
ok("sonuçtan sonra rakam yeni ifade başlatır", type(calc(["2", "+", "3"]), ["7"]).expr === "7");
ok("ikinci nokta eklenmez", type(initialCalc(), ["1", ".", "2", ".", "3"]).expr === "1.23");
ok("başta nokta → 0.", type(initialCalc(), ["."]).expr === "0.");
ok("işlem değiştirme: 2+ sonra × → 2×", type(initialCalc(), ["2", "+", "×"]).expr === "2×");
ok("± : 5 → −5 → 5", type(initialCalc(), ["5", "sign"]).expr === "−5" && type(initialCalc(), ["5", "sign", "sign"]).expr === "5");
ok("± : 2−5 → 2+5", type(initialCalc(), ["2", "−", "5", "sign"]).expr === "2+5");
ok("x²: 5 → 25", val(calc(["5", "sq"])) === "25");
ok("1/x: 4 → 0.25", val(calc(["4", "inv"])) === "0.25");
ok("π ve e sabitleri", val(calc(["pi"])) === "3.14159265359" && val(calc(["e"])) === "2.71828182846");
ok("EXP: 2 EXP 3 = 2000", val(calc(["2", "exp", "3"])) === "2000");
ok("2nd ters fonksiyon: asin(0.5)=30", val(calc(["asin", "0", ".", "5"], press(initialCalc(), "second"))) === "30" && press(initialCalc(), "second").second)
ok("geri sil: sin( tek hamlede silinir", type(initialCalc(), ["sin", "back"]).expr === "");
ok("AC temizler", type(initialCalc(), ["1", "2", "ac"]).expr === "");
ok("hata sonrası AC temizler", !press(calc(["1", "÷", "0"]), "ac").error);
let h = calc(["2", "+", "3"]);
h = calc(["4", "×", "4"], press(h, "ac"));
ok("geçmiş: en yeni başta", h.history[0].result === "16" && h.history[1].result === "5");
let many = initialCalc();
for (let i = 1; i <= 13; i++) many = calc([String(i % 10), "+", "1"], press(many, "ac"));
ok("geçmiş en çok 10", many.history.length === 10);
ok("geçmişe tıklayınca sonuç ifadeye eklenir", pickHistory(type(initialCalc(), ["2", "+"]), { expr: "4×4", result: "16" }).expr === "2+16");
let m = calc(["5"]);
m = press(m, "mplus"); m = press(press(m, "ac"), "3"); m = press(m, "mplus");
ok("hafıza M+ (5+3=8), MR ekler", m.memory === 8 && press(press(m, "ac"), "mr").expr === "8");
ok("M− ve MC", press(m, "mminus").memory === 8 - 3 && press(m, "mc").memory === 0);

// --- Klavye ---
const ctx = (o: Partial<KeyCtx> = {}): KeyCtx => ({ moveMode: false, titleFocused: false, mode: "scientific", hasInput: false, ...o });
const act = (key: string, o: Partial<KeyCtx> = {}, extra: object = {}) => keyToAction({ key, ...extra }, ctx(o));
ok("klavye: rakam, işlem, parantez, nokta, %, ^", JSON.stringify(["7", "+", "-", "*", "/", "(", ")", ".", "%", "^"].map((k) => (act(k) as { key: string }).key)) === JSON.stringify(["7", "+", "−", "×", "÷", "(", ")", ".", "%", "^"]));
ok("klavye: Enter ve = sonuç", (act("Enter") as { key: string }).key === "eq" && (act("=") as { key: string }).key === "eq");
ok("klavye: Backspace sil", (act("Backspace") as { key: string }).key === "back");
ok("klavye: Delete/Esc ilk basışta AC", (act("Escape", { hasInput: true }) as { key: string }).key === "ac" && (act("Delete", { hasInput: true }) as { key: string }).key === "ac");
ok("klavye: boşken Esc kapatır", act("Escape")?.type === "close");
ok("bilimsel kısayollar s c t l n r p e !", ["s", "c", "t", "l", "n", "r", "p", "e", "!"].map((k) => (act(k) as { key: string }).key).join() === "sin,cos,tan,log,ln,sqrt,pi,e,!");
ok("basit modda harf kısayolu yok", act("s", { mode: "basic" }) === null && act("p", { mode: "basic" }) === null);
ok("Alt+C aç/kapat", keyToAction({ key: "ç", code: "KeyC", altKey: true }, ctx())?.type === "toggle");
ok("Cmd/Ctrl kısayollarına dokunulmaz", act("c", {}, { metaKey: true }) === null && act("c", {}, { ctrlKey: true }) === null);

// --- Taşıma modu ---
ok("M taşıma modunu açar", act("m")?.type === "toggleMove");
const mv = act("ArrowRight", { moveMode: true }) as { dx: number; dy: number };
ok("taşıma modunda ok sağa", mv.dx > 0 && mv.dy === 0);
ok("W/A/S/D taşır", (act("w", { moveMode: true }) as { dy: number }).dy < 0 && (act("a", { moveMode: true }) as { dx: number }).dx < 0 && (act("s", { moveMode: true }) as { dy: number }).dy > 0 && (act("d", { moveMode: true }) as { dx: number }).dx > 0);
ok("Shift daha hızlı", Math.abs((act("ArrowDown", { moveMode: true }, { shiftKey: true }) as { dy: number }).dy) > Math.abs((act("ArrowDown", { moveMode: true }) as { dy: number }).dy));
ok("taşıma modunda rakam yazılmaz", act("5", { moveMode: true }) === null && act("Enter", { moveMode: true }) === null);
ok("Esc veya M ile taşıma modundan çıkılır", act("Escape", { moveMode: true })?.type === "exitMove" && act("m", { moveMode: true })?.type === "exitMove");
ok("başlık çubuğuna odaklıyken oklar taşır", act("ArrowLeft", { titleFocused: true })?.type === "move" && act("5", { titleFocused: true })?.type === "press");

// --- Sürükleme sınırı ---
const view = { w: 1000, h: 700 }, size = { w: 300, h: 500 };
ok("sürükleme: ekran dışına taşmaz", JSON.stringify(clampPos({ x: -50, y: -50 }, size, view)) === JSON.stringify({ x: 8, y: 8 }) && JSON.stringify(clampPos({ x: 5000, y: 5000 }, size, view)) === JSON.stringify({ x: 692, y: 192 }));
ok("sürükleme: içeride kalan konum aynı", JSON.stringify(clampPos({ x: 100, y: 120 }, size, view)) === JSON.stringify({ x: 100, y: 120 }));
ok("pencere ekrandan büyükse yine geçerli", clampPos({ x: 300, y: 300 }, { w: 2000, h: 2000 }, view).x === 8);

// --- Küresel durum: mod, konum, sayfa değişimi ---
initCalculator();
ok("başlangıçta açık, basit mod", getCalculator().open && getCalculator().mode === "basic");
closeCalculator();
openCalculator();
pressKey("4"); pressKey("2");
// Sayfa değişimi: Shell yeniden kurulur, modül durumu aynı kalır
ok("sayfa değişince açık kalır (ifade de korunur)", getCalculator().open && getCalculator().calc.expr === "42");
toggleCalculator();
ok("tekrar basınca kapanır, tekrar açılır", !getCalculator().open && (toggleCalculator(), getCalculator().open));
setMoveMode(true); closeCalculator();
ok("kapanınca taşıma modu söner", !getCalculator().moveMode && !getCalculator().open);
setMode("scientific");
ok("mod geçişi kaydedilir", getCalculator().mode === "scientific" && mem.get("calc_mode") === "scientific");
setPos({ x: 120, y: 80 });
ok("konum kaydedilir", mem.get("calc_pos") === JSON.stringify({ x: 120, y: 80 }));
setMode("basic");
ok("bilimselden basite dönülür", getCalculator().mode === "basic" && mem.get("calc_mode") === "basic");


// --- Ok tuşlarıyla ızgara gezintisi (basit düzen: 4 sütun, son satır 0 geniş) ---
const K = 50;
const basicGrid: NavItem[] = [];
["ac","sign","%","÷","7","8","9","×","4","5","6","−","1","2","3","+"].forEach((id, i) => basicGrid.push({ id, x: (i % 4) * K, y: Math.floor(i / 4) * K, w: K, h: K }));
basicGrid.push({ id: "0", x: 0, y: 4 * K, w: 2 * K, h: K }, { id: ".", x: 2 * K, y: 4 * K, w: K, h: K }, { id: "eq", x: 3 * K, y: 4 * K, w: K, h: K });
const nav = (from: string, d: "up" | "down" | "left" | "right") => navigateKey(basicGrid, from, d);
ok("ok: 5 → sağ 6, sol 4, yukarı 8, aşağı 2", nav("5", "right") === "6" && nav("5", "left") === "4" && nav("5", "up") === "8" && nav("5", "down") === "2");
ok("ok: kenarda yerinde kalır (dönmez)", nav("ac", "left") === "ac" && nav("ac", "up") === "ac" && nav("eq", "right") === "eq" && nav("eq", "down") === "eq");
ok("ok: geniş 0 tuşu 1 ve 2'nin altında; 0 → sağ ., 0 → yukarı komşu", nav("1", "down") === "0" && nav("2", "down") === "0" && nav("0", "right") === "." && ["1","2"].includes(nav("0", "up")));
ok("ok: . → sağ =, = → yukarı +", nav(".", "right") === "eq" && nav("eq", "up") === "+");
// Bilimsel: solda 4 sütunluk bilimsel ızgara, sağda basit ızgara
const sciGrid: NavItem[] = [...basicGrid.map((i) => ({ ...i, x: i.x + 5 * K })), ...["second","deg","(",")"].map((id, i) => ({ id, x: i * K, y: 0, w: K, h: K })), { id: "n!", x: 0, y: 4 * K, w: 4 * K, h: K }];
ok("ok: bilimselde ızgaralar arası geçiş", navigateKey(sciGrid, ")", "right") === "ac" && navigateKey(sciGrid, "ac", "left") === ")" && navigateKey(sciGrid, "n!", "right") === "0");
ok("ok: en yakın tuş (mod değişince)", nearestKey(basicGrid, { x: 5 * K, y: 10 }) === "÷" && nearestKey(basicGrid, { x: 10, y: 10 }) === "ac");


// --- Bölgeler arası gezinme (mod seçici → geçmiş/silme → tuşlar) ---
const zk = basicGrid.map((i) => ({ ...i, y: i.y + 100 }));
const zones = {
  seg: [{ id: "md:basic", x: 0, y: 0, w: 100, h: 30 }, { id: "md:scientific", x: 100, y: 0, w: 100, h: 30 }] as NavItem[],
  disp: [{ id: "hist", x: 120, y: 50, w: 30, h: 30 }, { id: "back", x: 160, y: 50, w: 30, h: 30 }] as NavItem[],
  keys: zk,
};
const zn = (c: string, d: "up" | "down" | "left" | "right", m: "basic" | "scientific" = "basic") => navigateZones(zones, c, d, m);
ok("bölge: seçicide → modu değiştirir, ← geri, kenarda yerinde", zn("md:basic", "right").mode === "scientific" && zn("md:scientific", "left", "scientific").mode === "basic" && zn("md:basic", "left").id === "md:basic" && zn("md:scientific", "right", "scientific").mode === undefined);
ok("bölge: seçici ↓ geçmiş/silme, ↑ yerinde", zn("md:scientific", "down", "scientific").id === "hist" && zn("md:basic", "up").id === "md:basic");
ok("bölge: geçmiş ←/→ kendi içinde, ↓ üst satırda yakın sütun, ↑ seçili mod", zn("hist", "right").id === "back" && zn("back", "right").id === "back" && zn("back", "down").id === "÷" && zn("hist", "up", "scientific").id === "md:scientific");
ok("bölge: ızgara üst satırdan ↑ geçmiş/silmeye, altta ↓ yerinde", zn("ac", "up").id === "hist" && zn("÷", "up").id === "back" && zn("eq", "down").id === "eq" && zn("5", "up").id === "8");
ok("bölge: bilinmeyen seçim → 5", zn("yok", "down").id === "5");
console.log(fails ? `\n${fails} kontrol BAŞARISIZ` : "\nTüm kontroller geçti");
process.exit(fails ? 1 : 0);
