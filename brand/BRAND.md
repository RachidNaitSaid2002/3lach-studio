# 3lach.ai brand kit
Status: v1 DEFINED (2026-11-29), extracted from the existing logo (brand/logo/3lach-logo-transparent.png). Logo not redesigned.
Single source of truth: brand/tokens.json (used by every Remotion template via remotion/src/brand/tokens.ts).

Personality: curious young Moroccan tech nerd explaining to a friend. Not a news channel.

## Colours
Dark ground `#0B0B10` (logo disc), surface `#17161F`, text `#F6F2EC`, muted `#8E8A9A`, paper `#EEE7DE` (light scenes).
Accent `#FF4F1A` (logo "AI") is the only "loud" colour: keyword, active caption word, highlight box.
Gradient `#FF5020 -> #FF2D73` (logo ring) for rings, big hero words, FOLLOW pill. Accent2/danger `#FF3366`, success `#2FD58A`.

## Type
Cairo (OFL, variable 200–1000) for Arabic AND Latin in one line: 1000 for hook/keywords, 800 titles, 600 body.
JetBrains Mono 600, uppercase, tracked: small labels (`01 · palette`). On-screen Arabic: no tashkeel (stripped at draw time).
Latin runs inside Arabic lines are bidi-isolated (Kit.tsx `Mixed`, `Caption`).

## Files
- logo: 3lach-mark.svg/png (transparent), 3lach-wordmark-on-dark/light.svg, *-dark/light.png, *-transparent.png
- brand/out: avatar.png, brand-board.png, cover-template.png, sample-frame(.png, -safezones.png), intro-sting.mp4 (0.9 s), end-card.mp4 (2.5 s)
- Regenerate: `cd remotion && node scripts/render-brand.mjs` (logo SVGs: `uv run --with fonttools --with uharfbuzz python brand/tools/make_logo.py`)

## Layout
Safe zone (tokens.safe): top 250, bottom 400, right 150 below y 880. Cover: all content inside y 240–1680 (3:4 grid crop).
