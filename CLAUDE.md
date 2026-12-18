# Astra — notes for Claude

Astra is a Three.js (r160) browser action game based on Indian mythology. It's live at https://astra-black.vercel.app and Vercel redeploys on every push to `main`.

## How the code is laid out
- All game code is in `index.html` (one ES module) plus `camera.js`. There's no build step and no npm for the web game.
- three.js is in `lib/three/` (import map in `index.html`). The fonts are in `lib/fonts/`.
- Assets: `anim/` (clips), `chars/` (packed skinned characters), `models/`, `statues/`, `tex/`, `vo/`, `music/`.
- `desktop/` is the Electron Mac app. `.github/workflows/mac-app.yml` builds the .dmg files.

## Rules that keep it smooth (don't break these)
- **Begin** unlocks only after every fetch/loader finishes, and after the warm-up compiles all shaders (the village, forest, cinematic sky, every enemy type and both bosses). If you add a new enemy, material variant or scene, add it to the warm-up block (search `Build 36`).
- Exactly 6 point lights are ever visible (`LPOOL`). `lightScan()` runs every frame and turns any extra `PointLight` into a virtual light. Never change the count of visible lights mid-game.
- Don't load or `needsUpdate` textures during play.
- Bump `VERSION` in `sw.js` on every release.

## Skills in `.claude/skills`
These come from `majidmanzarpour/threejs-game-skills` (MIT), `gamedev-skills/awesome-gamedev-agent-skills` (Apache-2.0) and `cloudai-x/threejs-skills` (MIT).
- Start with `threejs-game-director`. It routes to gameplay, AAA graphics, VFX, UI, debug/profiling and QA.
- The skills assume a TypeScript/Vite scaffold. Astra is a single `index.html`, so apply their rules (budgets, the 5-beat VFX timing, the trauma² shake, the scorecard) in place. Don't re-scaffold the game.
- Score graphics work with `threejs-aaa-graphics-builder/references/visual-scorecard.md`.

## Known weak spot: animation
Clips in `anim/*.json` are reduced to 13 bones at 20 fps (no feet, head, hands or spine chain), on a custom rig. The real fix is a full-skeleton rig (Mixamo or Tripo auto-rig) with `AnimationMixer` and cross-fades, plus foot planting.
