# Next steps

A running hand-off note for whoever (or whichever session) picks this up.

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
