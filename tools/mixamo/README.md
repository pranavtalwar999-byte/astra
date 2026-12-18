# Mixamo → Astra converter

Turns Mixamo FBX downloads into Astra's files.

1. In Mixamo, with **Veer_for_Mixamo** as the active character, download the animation: FBX Binary, 30 fps, **Without Skin**, keyframe reduction none. Name it `veer_<name>.fbx`.
2. `cd tools/mixamo && npm i three@0.160.0`
3. `node build.mjs - ../../ /path/to/veer_<name>.fbx` writes `anim/mx/<name>.json`. To rebuild the rig, pass a skinned FBX as the first argument instead of `-`; it writes `chars/veer_rig.glb`.
4. Add `<name>` to `MX_CLIPS` in `index.html` and use it in `mxHero` or `MX_ATK`.
