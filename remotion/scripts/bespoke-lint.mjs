// Lint for Claude-written bespoke scenes (TypeScript AST). node scripts/bespoke-lint.mjs <dir>  -> exit 1 on any error.
// Rules (owner, Phase 5):
//  1. imports only from "@kit", "react", "remotion" (relative paths refused too)
//  2. no visible text that does not come from the approved dictionary: JSX text with letters/digits is refused;
//     a JSX {child} may only be JSX, a T(...)/t(...) call, `children`, or a conditional / map producing those;
//     any string or template string with Arabic letters, or with words that are not CSS / kit vocabulary, is refused
//     (so constants and template strings cannot smuggle text); text keys are allowed only as the argument of
//     T()/t()/useWord() or the k= prop of <Txt>
//  3. layout numbers are allowed (numeric literals), but never rendered as a JSX child and never as a string of digits
//  4. no randomness, time, network, storage, DOM, eval, dynamic import, media components, url(), innerHTML
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const ts = require("typescript");

const ALLOWED_IMPORTS = new Set(["@kit", "react", "remotion"]);
const BANNED_IDS = new Set(["Date", "fetch", "XMLHttpRequest", "WebSocket", "eval", "Function", "setTimeout", "setInterval", "requestAnimationFrame",
  "require", "process", "globalThis", "window", "document", "localStorage", "sessionStorage", "navigator", "indexedDB", "staticFile",
  "Img", "Video", "Audio", "OffthreadVideo", "IFrame", "Html5Audio", "Html5Video", "Gif", "Lottie"]);
const BANNED_PROPS = new Set(["dangerouslySetInnerHTML", "innerHTML", "outerHTML", "random"]);
const TEXT_FUNCS = new Set(["T", "t"]);
// words allowed inside strings: CSS + SVG + kit vocabulary (never prose)
const VOCAB = new Set(`px em rem vw vh deg rad turn ms s rgba rgb hsl hsla linear radial conic gradient repeating transparent currentcolor
inherit initial none auto solid dashed dotted double absolute relative fixed sticky flex grid inline block column row wrap nowrap center start end
stretch between around evenly space baseline left right top bottom middle hidden visible scroll clip cover contain repeat no ease in out bezier
cubic steps normal bold bolder lighter italic uppercase lowercase capitalize screen multiply overlay lighten darken difference exclusion
saturate blur drop shadow brightness contrast grayscale hue rotate sentiment invert opacity sepia translate translatex translatey scale scalex
scaley skew matrix perspective rotatex rotatey rotatez preserve flat backface pointer default round square butt miter bevel evenodd nonzero
userspaceonuse objectboundingbox ellipse circle closest farthest side corner at to from black white red pt url rtl ltr isolate embed
plaintext break word anywhere keep all ellipsis pre line sans serif monospace inset outset ridge groove solid border box content padding
fill stroke visiblepainted painted var calc min max clamp img svg g path rect line polyline polygon text tspan defs stop main
laptop phone desktop tablet chip lock alert bot money chart globe user server mail eye brain clock car shield cloud camera code battery
accent danger neutral dark paper ring bar stack ui
gauge doc person nodes tiles bars beams warn lib`.split(/\s+/));

// drawn assets: each one in at most 2 scenes of a reel (KIT rule 10); generic containers / backgrounds are not counted
const ASSETS = new Set(["Phone", "Laptop", "Desktop", "Tablet", "AppUI", "Character", "Vault", "LockGlyph", "WarnBadge", "PassChip",
  "Car", "Gauge", "Money", "Bars", "LineChart", "DocCard"]);
const MAX_SCENES_PER_ASSET = 2;
const assetUse = new Map();

function lintFile(file) {
  const used = new Set();
  const src = fs.readFileSync(file, "utf8");
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const errs = [];
  const at = (n) => sf.getLineAndCharacterOfPosition(n.getStart()).line + 1;
  const err = (n, msg) => errs.push(`${path.basename(file)}:${at(n)}  ${msg}`);

  const isKeyArg = (n) => {
    const p = n.parent;
    if (ts.isCallExpression(p) && p.arguments[0] === n && ts.isIdentifier(p.expression) && (TEXT_FUNCS.has(p.expression.text) || p.expression.text === "useWord" || p.expression.text === "w")) return true;
    if (ts.isJsxAttribute(p) && p.name.getText() === "k") return true;
    if (ts.isJsxExpression(p) && ts.isJsxAttribute(p.parent) && p.parent.name.getText() === "k") return true;
    return false;
  };
  // true when n is (part of) a property value inside a JSX style={{…}} object
  const inStyle = (n) => {
    for (let p = n.parent; p; p = p.parent) {
      if (ts.isJsxAttribute(p)) return p.name.getText() === "style";
      if (ts.isJsxElement(p) || ts.isJsxSelfClosingElement(p) || ts.isBlock(p) || ts.isSourceFile(p)) return false;
    }
    return false;
  };
  const checkString = (n, text) => {
    if (isKeyArg(n)) return;
    // probe markers (never rendered): data-proto="v", data-proto-text="1"|"ui", data-proto-clip / data-proto-ui
    if (ts.isJsxAttribute(n.parent) && /^data-proto(-[a-z]+)?$/.test(n.parent.name.getText()) && ["v", "1", "ui", "clip", ""].includes(text)) return;
    // ids and React keys are never rendered (KIT: <Character id="s03dev" />, SVG gradient ids): a short identifier only
    const attr = ts.isJsxAttribute(n.parent) ? n.parent.name.getText() : null;
    if ((attr === "id" || attr === "key") && /^[A-Za-z][A-Za-z0-9_-]{0,31}$/.test(text)) return;
    // text keys / word ids are not text (T() / useWord() resolve and verify them; rendering them raw is refused by the JSX rule)
    if (/^S\d{2}\.[a-z]+\d*$/.test(text) || /^l\d+w\d+$/.test(text)) return;
    const where = attr ? `in prop ${attr}=` : "in a string";
    if (/[؀-ۿ]/.test(text)) return err(n, `Arabic text ${where} "${text.slice(0, 30)}" -> visible text only with <Txt k=…> / T(…)`);
    if (/^\s*#[0-9a-fA-F]{3,8}\s*$/.test(text)) return;
    const words = text.toLowerCase().replace(/#[0-9a-f]{3,8}\b/g, " ").match(/[a-z]+/g) || [];
    const bad = words.filter((w) => !VOCAB.has(w));
    if (bad.length) {
      const hint = attr === "id" || attr === "key"
        ? `an ${attr} must be a short identifier (letters, digits, - or _, no spaces), e.g. ${attr}="s03a"`
        : `a string ${where} may be shown on screen: pass T("<key>") from your segment's texts, or remove it`;
      return err(n, `text-like string ${where} "${text.slice(0, 40)}" (word "${bad[0]}"): ${hint}`);
    }
    if (inStyle(n)) return; // a value inside style={{…}} is CSS (e.g. scale: `${f} 1`), never rendered as text
    if (/^\s*[\d\s.,:/+-]+\s*$/.test(text) && /\d/.test(text) && !/^\s*-?\d+(\.\d+)?\s*$/.test(text.trim()) === false && text.trim().length > 0 && !/[a-z%]/i.test(text)) {
      return err(n, `number as a string "${text}" -> numbers on screen come only from T()`);
    }
  };
  const childOk = (e) => {
    if (!e) return true;
    if (ts.isParenthesizedExpression(e)) return childOk(e.expression);
    if (ts.isJsxElement(e) || ts.isJsxSelfClosingElement(e) || ts.isJsxFragment(e)) return true;
    if (e.kind === ts.SyntaxKind.NullKeyword || e.kind === ts.SyntaxKind.FalseKeyword || (ts.isIdentifier(e) && e.text === "undefined")) return true;
    if (ts.isIdentifier(e) && e.text === "children") return true;
    if (ts.isPropertyAccessExpression(e) && e.name.text === "children") return true;
    if (ts.isConditionalExpression(e)) return childOk(e.whenTrue) && childOk(e.whenFalse);
    if (ts.isBinaryExpression(e) && (e.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken || e.operatorToken.kind === ts.SyntaxKind.BarBarToken)) return childOk(e.right);
    if (ts.isCallExpression(e)) {
      if (ts.isIdentifier(e.expression) && TEXT_FUNCS.has(e.expression.text)) return true;
      if (ts.isPropertyAccessExpression(e.expression) && e.expression.name.text === "map") return true; // callback bodies are checked too
    }
    return false;
  };

  const visit = (n) => {
    if ((ts.isJsxSelfClosingElement(n) || ts.isJsxOpeningElement(n)) && ASSETS.has(n.tagName.getText())) used.add(n.tagName.getText());
    if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) {
      const m = n.moduleSpecifier && n.moduleSpecifier.text;
      if (m !== undefined && !ALLOWED_IMPORTS.has(m)) err(n, `import "${m}" refused (only @kit, react, remotion)`);
      return;
    }
    if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword) err(n, "dynamic import() refused");
    if (ts.isIdentifier(n) && BANNED_IDS.has(n.text) && !(ts.isPropertyAccessExpression(n.parent) && n.parent.name === n)) err(n, `"${n.text}" is not allowed in bespoke scenes`);
    if (ts.isPropertyAccessExpression(n) && BANNED_PROPS.has(n.name.text)) err(n, `".${n.name.text}" is not allowed`);
    if (ts.isJsxAttribute(n) && BANNED_PROPS.has(n.name.getText())) err(n, `${n.name.getText()} is not allowed`);
    if (ts.isJsxText(n) && /[\p{L}\p{N}]/u.test(n.text)) err(n, `JSX text "${n.text.trim().slice(0, 30)}" -> use <Txt k=…>`);
    if (ts.isJsxExpression(n) && (ts.isJsxElement(n.parent) || ts.isJsxFragment(n.parent)) && !childOk(n.expression)) err(n, `JSX child {${n.expression?.getText().slice(0, 30)}} may render text/numbers -> only JSX, T(…), children`);
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) checkString(n, n.text);
    if (ts.isTemplateExpression(n)) {
      checkString(n.head, n.head.text);
      n.templateSpans.forEach((s) => checkString(s.literal, s.literal.text));
    }
    if (ts.isStringLiteral(n) && /url\s*\(/i.test(n.text)) err(n, "url(...) refused (no external resources)");
    ts.forEachChild(n, visit);
  };
  visit(sf);
  assetUse.set(path.basename(file), used);
  return errs;
}

const dir = process.argv[2];
const files = fs.readdirSync(dir).filter((f) => /\.(tsx?|jsx?)$/.test(f) && f !== "scenes.ts" && f !== "scenes.tsx").map((f) => path.join(dir, f));
const all = files.flatMap(lintFile);
const byAsset = {};
for (const [f, u] of assetUse) for (const a of u) (byAsset[a] = byAsset[a] || []).push(f);
for (const [a, fs_] of Object.entries(byAsset)) {
  if (fs_.length > MAX_SCENES_PER_ASSET) {
    // every scene after the 2nd is named, so the repair round knows which scenes to change
    for (const f of fs_.sort().slice(MAX_SCENES_PER_ASSET)) all.push(`${f}:1  <${a}> used in ${fs_.length} scenes (${fs_.sort().join(", ")}): max ${MAX_SCENES_PER_ASSET} scenes per drawn asset, use another visual`);
  }
}
for (const e of all) console.log("LINT", e);
console.log(all.length ? `lint: ${all.length} error(s) in ${files.length} file(s)` : `lint: ok (${files.length} file(s))`);
process.exit(all.length ? 1 : 0);
