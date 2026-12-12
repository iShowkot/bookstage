# Next steps

A running hand-off note for whoever (or whichever session) picks this up.

## Photo shots: where it stands

Live: three grass views, Photo / 3D split, falling petals, video download.

1. Not yet checked on a real phone: petal frame rate and video recording time
   on a budget Android are the open questions. Measured only on a software
   GPU in the build sandbox (0.4 s per preview frame there).
2. Music: each track starts at its beginning. Listen to each and set `from`
   in scripts/fetch-music.mjs where a later passage suits 6 seconds better.
   No Bengali or Hindi music yet: public-domain recordings are scarcer.
3. The close view's nearest edge is sharper in the browser than in the render.
4. Petals do not cast shadows on the book.
5. Next scenes: several books on a flight of steps; a lakeside seat; falling
   leaves. Survey Poly Haven's seating and structures models first.
6. Pushing to the `shots` branch cancels a render in progress. Wait for it.

## Places: seen and tuned on the live site (12 Dec 2026)

All nine download in the deploy workflow and were checked on the live site at
four directions each. Each now opens facing its best side (`turn` in
`src/places.js`). Still worth doing:

- The surfaces are the weakest part of each picture: procedural wood and
  stone next to a real photograph. Scanned materials are the next step.
- The stone slab is too bright in the night harbour.
- Check on a real phone; the review was done in a desktop pane.

The build environment still cannot reach Poly Haven, so review happens on the
live site after each deploy.

## Realism, still to do

- Scanned wood, stone and cloth for the surfaces the book rests on (Poly
  Haven textures; same download approach as the places).
- Real depth of field (the backdrop is blurred, the table is not).
- A slower physically-accurate render at download time on capable devices
  (`three-gpu-pathtracer`).
- A sharper 8k backdrop fetched only at download time.

## Interface, still to do

- Light theme switch (agreed earlier, not built).
- Thumbnails for the six built sets that show the writer's own cover.
- A real budget-Android test of the new dock and sheet.
- Test the first screen with real writers: does anyone miss the sample link?

## Then

- Rounded hardcover spine, dust jacket, tablet and phone formats, series mode
- Foil and emboss mask, open-book pose
- Saved session, shareable setup link
- Turntable video with CC0 music, launch-kit zip
- Bangla and Hindi interface with language detection
- "Buy me a cha" button (links in one config file)
- Local trim sizes and store presets (verify Rokomari and local press sizes)

See `DECISIONS.md` for what was agreed and why.

## Status, Dec 12 2026
Done: photo scenes in the strip with angles on the picture; effects engine (petals, leaves, snow, rain, light motes; amount, wind); Your photo (upload, place, effects, still and video).
Next: new composed scenes one at a time (stone steps + several books + falling leaves; lakeside bench at golden hour + light motes; rainy window ledge + rain), each with its own default effect. Then phone testing on real devices, music excerpt offsets, Bengali/Hindi music.
