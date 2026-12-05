"use client";
// Tek sayfa: ortada hesap makinesi, sağ üstte tema düğmesi. Kapatılırsa ortada "aç" düğmesi çıkar.
import { useEffect, useState } from "react";
import { Calculator as CalcIcon, Leaf, Moon, Sun } from "lucide-react";
import Panel from "@/components/Calculator";
import InstallButton from "@/components/InstallButton";
import { initCalculator, openCalculator, toggleCalculator, useCalculator } from "@/lib/calculator/store";
import { t } from "@/lib/strings";
import { setupWindowSize, syncAppAttr, useAppMode } from "@/lib/appmode";

const THEMES = ["light", "dark", "green"] as const;
type Theme = (typeof THEMES)[number];
const ICON = { light: Sun, dark: Moon, green: Leaf } as const;
const THEME_KEY = "calc_theme";

export default function App() {
  const { ready, open } = useCalculator();
  const [theme, setTheme] = useState<Theme>("light");
  const app = useAppMode();

  useEffect(() => {
    initCalculator();
    /* eslint-disable react-hooks/set-state-in-effect */
    const cur = document.documentElement.dataset.theme as Theme;
    if (THEMES.includes(cur)) setTheme(cur);
    /* eslint-enable react-hooks/set-state-in-effect */
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);

  // Uygulama modu: <html data-app>, pencere boyutu
  useEffect(() => {
    syncAppAttr(app);
    return app ? setupWindowSize() : undefined;
  }, [app]);

  // Üst çubuk rengi = temanın zemin rengi (CSS'teki --app-bg)
  useEffect(() => {
    const color = getComputedStyle(document.documentElement).getPropertyValue("--app-bg").trim();
    if (!color) return;
    const metas = document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]');
    if (metas.length === 0) {
      const m = document.createElement("meta");
      m.name = "theme-color";
      m.content = color;
      document.head.appendChild(m);
    } else metas.forEach((m, i) => { if (i === 0) { m.content = color; m.removeAttribute("media"); } else m.remove(); });
  }, [theme]);

  // Alt + C: aç/kapat (uygulama modunda kapalı)
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (app || e.defaultPrevented || e.repeat || !e.altKey || e.ctrlKey || e.metaKey || e.code !== "KeyC") return;
      e.preventDefault();
      toggleCalculator();
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [app]);

  const next = () => {
    const n = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length];
    setTheme(n);
    document.documentElement.dataset.theme = n;
    try { localStorage.setItem(THEME_KEY, n); } catch {}
  };
  const Icon = ICON[theme];

  return (
    <main className="stage" data-app-stage={app ? "1" : undefined}>
      <div className="app-drag" aria-hidden />
      <button type="button" className="theme-btn" onClick={next} aria-label={t("theme.switch", { name: t(`theme.${theme}`) })} title={t(`theme.${theme}`)}>
        <Icon size={18} aria-hidden />
      </button>
      {!app && <InstallButton />}
      {ready && <Panel />}
      {ready && !open && !app && (
        <button type="button" className="reopen" onClick={openCalculator}>
          <CalcIcon size={20} aria-hidden /> {t("app.reopen")}
        </button>
      )}
    </main>
  );
}
