import raw from "../../../brand/tokens.json";
import { useLayoutEffect, useState } from "react";
import { continueRender, delayRender, staticFile } from "remotion";

export const T = raw;
export const C = raw.colors;
export const GRAD = `linear-gradient(135deg, ${C.gradient[0]}, ${C.gradient[1]})`;

export const FONT_AR = `"${raw.fonts.arabic}", sans-serif`;
export const FONT_MONO = `"${raw.fonts.mono}", monospace`;

// Strip Arabic diacritics for on-screen text (tashkeel stays only in the TTS script).
export const noTashkeel = (s: string) => s.replace(/[ً-ْٰ]/g, "");

// Load local font files once, block render until ready. No network.
let fontsPromise: Promise<void> | null = null;
export let fontsLoaded = false;
export const ensureFonts = () => {
  if (fontsPromise || typeof document === "undefined") return fontsPromise;
  const handle = delayRender("fonts");
  const faces = Object.entries(raw.fonts.files).map(
    ([family, file]) => new FontFace(family, `url(${staticFile(file)})`, { weight: "100 1000" }),
  );
  fontsPromise = Promise.all(faces.map((f) => f.load())).then((fs) => {
    fs.forEach((f) => document.fonts.add(f));
    fontsLoaded = true;
    continueRender(handle);
  });
  return fontsPromise;
};

// Re-render once fonts are in, so text measurement (FitText) uses the real font.
export const useFontsReady = () => {
  const [ok, setOk] = useState(fontsLoaded);
  useLayoutEffect(() => {
    if (ok) return;
    const h = delayRender("fonts-ready");
    (ensureFonts() ?? Promise.resolve()).then(() => {
      setOk(true);
      continueRender(h);
    });
  }, [ok]);
  return ok;
};
