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

## Veer's animation (Build 37)
- Veer uses `chars/veer_rig.glb` (his own mesh, auto-rigged in Mixamo, legs repaired in Build 43: 52 bones with fingers, feet and toes) and 30 mocap clips in `anim/mx/*.json` (52 bones, 30 fps), played through an `AnimationMixer` with cross-fades (`mxHero`, `mxPlay`).
- The old 13-joint rig is kept as sockets on the new bones (`upgradeHeroMX`), so `R.rA.hand`, `R.spine` and `R.neck` still work for weapons, trails and VFX. The hand socket is rotated so the blade runs along the Mixamo hand's −Z.
- Attack moves map to clips in `MX_ATK`. Each clip's impact frame is measured at load (fastest hand, or foot for kicks), and `mxAtkT` scrubs the clip so the impact lands in the move's hit window.
- To add a clip: export it from Mixamo for the Veer_for_Mixamo character (FBX, 30 fps, without skin), convert it with the FBX → clip script (see README), drop it in `anim/mx/` and add it to `MX_CLIPS`.
- Running uses the `sprint` clip. Its playback speed = Veer's speed / 4.58 m/s, the clip's measured stance-foot speed, so the feet don't skate. Top run speed is 5.6 m/s to match the mocap stride.
- `mxFeet` (Build 42) plants the mesh's real soles, not bones: about 65 sole vertices per foot are skinned each frame (`applyBoneTransform`) and the body is lifted so the lowest one sits on `groundAt()` (0…0.6 m, rises fast, sinks slowly). It also samples a coarse whole-body set, so lying or kneeling rests on the lowest point. Before measuring, update the parents and then call `spin.updateMatrixWorld(true)`, or a stale lift and a stale skin bind-inverse leak into the result.
- To verify feet, measure skinned sole vertices against `groundAt()` (see `tools/feetmesh` approach), not bone positions.
- Enemies and other characters still use the old 13-bone clips in `anim/*.json`.

## Village materials and props (Build 40)
- Walls, roof tiles, thatch, village earth, wood, the red wall band and temple sandstone use Poly Haven CC0 maps in `tex/pbr/` (`clay_plaster`, `clay_roof_tiles_02`, `thatch_roof_angled`, `red_mud_stones`, `weathered_brown_planks`, `red_plaster_weathered`, `granite_wall`). Each albedo was resized to 1024 and its brightness matched to the map it replaced, so the existing material tints still work.
- Props are Poly Haven CC0 models in `models/ph/*.glb`, decimated and with 256–512 px textures (gltf-transform). They are placed in the block after the `hut(...)` calls and drawn as one `InstancedMesh` per prop part. `PROPS.ready` is awaited before the warm-up, so add new props to that block, not at runtime.
- The 9 intact village houses are your models `models/house_kerala.glb` (Kerala tharavadu) and `models/house_chola.glb` (Chola village house), meshopt-compressed with JPEG textures (decoder in `lib/three/addons/libs/`). `houseModel()` places them (front door on the model's +Z) and they load in the props block. The burnt, broken and special (`unique`) houses are still built in code because the fire and cinematic scripts use their materials. Their roof tiles don't cast shadows; the roof deck under them does.

## Veer's leg rig repair (Build 43)
- Mixamo's auto-rig (confused by the dhoti) skinned the left shin and foot to the RIGHT leg bones, put the ankles 0.32 m above the soles and left out the left toe bone. Both legs then moved together ("hopping").
- `tools/mixamo/fix_legs.mjs <in.glb> <out.glb>` moves the leg joints to the mesh (knees 0.50 m, ankles 0.10 m, toes forward on +Z), adds `mixamorigLeftToeBase`, recomputes leg weights by distance to the bone segments (side by x, blended across the dhoti), and re-binds. Run it again if the rig is ever re-exported from Mixamo.
- Check rig changes with a side view of a run clip (one foot forward, one back), not just bone numbers.
