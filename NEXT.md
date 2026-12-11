# Next steps

A running hand-off note for whoever (or whichever session) picks this up.

## First: look at the real places on the live site

The nine photographed places are downloaded by the deploy workflow, not in the
build environment, so **nobody has yet seen them with their real photographs**.
The pipeline was tested end to end with synthetic test files and with the
low-detail stand-ins. After the first deploy:

1. Check the workflow run. The "places" step prints one line per place and
   raises a warning if any failed to download.
2. Open each place. Set a good default direction for each (`turn` in
   `Stage.looks`, could move into `src/places.js`) so the best part of the
   photograph sits behind the book.
3. Watch for a grey sheen on the cover in very bright places; lower the
   exposure target or the cover's reflectance in places if it shows.
4. Judge the default background blur (0.1) against real photographs.

If the build environment needs the files directly, allow `api.polyhaven.com`
and `dl.polyhaven.org` in the session's network settings and run
`npm run places`.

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
