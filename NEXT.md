# Next steps

A running hand-off note for whoever (or whichever session) picks this up.

## Priority: real-looking renders

Showkot's direction: renders must look real, with the book placed in real,
beautiful places people can explore (outdoors, café, lakeside seating).

1. Download high-resolution 360° places from Poly Haven (CC0): look for café
   or restaurant interiors, lakeside or pier, park bench, garden, library or
   study, window-lit room, terrace at sunset. Hosts: `api.polyhaven.com`
   (catalogue: `/assets?t=hdris`, files: `/files/<id>`), `dl.polyhaven.org`.
2. Ship each place as a tone-mapped JPG backdrop (about 8k wide) plus a small
   HDR for lighting, lazy-loaded per scene. Keep the repo lean; consider Git
   LFS or a release asset if the total passes about 100 MB.
3. Project the ground so the book sits on the real surface (three.js
   `GroundedSkybox`), with a shadow catcher under the book.
4. Add scanned wood, stone and cloth materials for the built sets.
5. Depth-of-field blur, and a slower physically-accurate render at download
   time on capable devices (`three-gpu-pathtracer`).

## Then

- Rounded hardcover spine, dust jacket, tablet and phone formats, series mode
- Foil and emboss mask, open-book pose
- Saved session, shareable setup link, scene thumbnails
- Turntable video with CC0 music, launch-kit zip
- Bangla and Hindi interface with language detection
- "Buy me a cha" button (links in one config file)
- Phone layout polish and a real budget-Android test
- Local trim sizes and store presets (verify Rokomari and local press sizes)

See `DECISIONS.md` for what was agreed and why.
