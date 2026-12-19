# Astra — The Night the Earth Woke

An Indian-mythology action game (Prologue + Chapter I) built in Three.js and played in the browser.

## Play locally
Serve the folder with any static server, e.g. `npx serve .` or `python3 -m http.server`, then open `index.html`.

## Controls
WASD move · click / J light attack · K or Ctrl/⌘+click heavy · Space jump · Shift dodge · C roll · F kick · L block/parry · E interact/finisher · T lock-on · Q Kaal Astra · R Veera Rasa · Tab techniques · Esc pause

## Performance and delivery (Build 36+)
Astra is a static site on Vercel, so "the backend" is the delivery layer. It is set up so nothing downloads or compiles while you play:

- **Everything loads first.** Every fetch and three.js loader is counted, and **Begin** only unlocks once all files are in memory and the HDR skies are built.
- **Shaders are compiled up front.** The village, forest, cinematic sky, every enemy type and both bosses are rendered once off-screen through the full post chain (AO, depth of field, bloom), so the forest, bosses and cutscenes don't freeze on first appearance.
- **Fixed light count.** The scene always has exactly 6 point lights (a pool fed by the nearest real lights), checked every frame. Adding a `PointLight` anywhere is safe: it joins the pool and never forces shaders to recompile.
- **three.js is in the repo** (`lib/three`, r160), so there's no outside CDN.
- **Caching.** `vercel.json` caches assets for a day (stale-while-revalidate for a week). `sw.js` keeps every game file on the player's device after the first visit.
- **When you ship a build, bump `VERSION` in `sw.js`** (e.g. `astra-b37`) so players get the new files.
- The HUD only writes to the page when a value changes.

## Asset credits
Village textures (`tex/pbr/`) and props (`models/ph/`) are from [Poly Haven](https://polyhaven.com), CC0.
