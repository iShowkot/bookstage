# Decisions

Calls made while building, newest stage last. Each one can be overruled; the
reason is given so you know what changes if you do.

## Agreed with Showkot before building

| Topic | Decision |
| --- | --- |
| Rendering | Everything is true 3D rendered in the browser. No photo templates. |
| Input | Front cover alone is enough. Spine and back are generated from it. Optional: own spine, own back, or a full print wrap that is sliced automatically. |
| Formats (first release) | Paperback, hardcover, hardcover with dust jacket, tablet, phone, plus stacks, rows and series sets. |
| Scenes | Studio, writer's desk, bookshelf, bookstore table, reading nook, floating hero, outdoor. Each scene exposes only controls that cannot break it. |
| Downloads | PNG (transparent), PNG/JPG with scene, named size presets, turntable video with optional CC0 music, one-click launch kit zip. |
| Support button | "Buy me a cha": SupportKori for Bangladesh, a card option for everyone else. Never shown as a gate before download. Links live in one config file. |
| Name and home | Bookstage, `iShowkot/bookstage`, GitHub Pages, MIT. |
| First screen | The tool is the homepage, with a sample book already on stage. |
| Devices | Full tool on desktop, working tool on phones. Budget Android is the baseline. |
| Languages | English, Bangla, Hindi. Detected from browser language, then timezone. No IP lookup. |
| Look | Quiet dark studio, neutral greys only. |
| Extras now | Finishes, foil and emboss, open-book pose, shareable setup link, saved session, series mode. |
| Extras later | Cover A/B compare, props, embeddable viewer, box set, audiobook, e-ink reader. |
| Not doing | AI backgrounds, accounts, cloud storage. |

## Stage 1: core book, studio, export

- **Vite + plain three.js, no UI framework.** The interface is small; a
  framework would add weight budget phones pay for and a barrier for
  contributors.
- **Units are metres and the book is built from trim size and page count.**
  Page thickness uses the spine formulas print-on-demand services publish
  (0.0025 in per page cream, 0.002252 in white). Real paper stocks vary, so
  the spine readout is a close estimate, not a printer's specification.
- **Neutral tone mapping.** Filmic curves look more "cinematic" but shift
  cover colours, and colour accuracy matters more here.
- **Shadow-only floor.** The backdrop is the scene background colour and the
  floor draws nothing but shadow. That gives a seamless sweep in any colour
  and lets the shadow survive into a transparent PNG.
- **Small shadow map, wide blur, plus a contact shadow.** A sharp shadow is
  the quickest giveaway of a rendered object.
- **Lighting is a generated room environment**, so the repo ships no
  third-party image files yet.
- **The sample cover is drawn in code** for the same reason.
- **Dropping a cover sets the trim size to match its shape** (nearest preset
  within 2%, otherwise a custom width), so artwork is never stretched.
- **Spine text is left off under 6 mm**, the usual minimum printers set.
- **Spine text reads top to bottom.**
- **Images are capped at 4096 px on the long side** to protect phone memory.
- **The stage preview has the same shape as the download**, so what is framed
  is what is saved.
- **Trim size list is provisional.** It has common international sizes. The
  sizes Bangladeshi and Indian presses actually use, and Rokomari's image
  requirements, still need to be looked up before local presets are added.
- **Hardcover has a flat spine and square boards for now.** Rounded spine,
  hinge groove and head bands come with the stage 3 format work.

## Stage 2: seven scenes

- **Every scene is built in code**: generated wood, cloth and plaster
  textures, a lathe-turned mug, a pencil, anonymous shelf neighbours. No
  photographs or downloaded models, so there is nothing to license.
- **Honest state of realism:** the scenes read as clean 3D illustration, not
  as photographs. The biggest gains still available are real scanned
  materials and image-based lighting (CC0 sets from Poly Haven would fit the
  licence), depth-of-field blur, and bevelled book edges. The build
  environment could not download those assets, so they are not in yet.
- **Each scene exposes only safe options**: surface and wall colours, and on
  the shelf whether the book faces out or sits spine-out. Pose buttons and the
  Front/Angle/Spine/Back views appear only where they make sense (studio,
  floating).
- **Camera travel is limited per scene** so nobody can orbit past the edge of
  a set or under a table.
- **Scene picker is a row of named buttons under the stage.** Thumbnails that
  show the writer's own cover in each scene are planned; rendering seven
  previews on every change is too heavy for the baseline phone without care.
- **Shelf neighbours carry no titles** so nothing competes with the book.
- **Bookstore stack height adapts** to the book's thickness (3 to 7 copies).
- **Transparent PNG is offered only in studio and floating.** Elsewhere the
  file is saved with its background and the tool says so.
- **Outdoor backdrop is a generated out-of-focus garden.** It is a flat
  backdrop, so it does not shift as the camera moves.

## Realism pass (in progress)

Showkot's direction: renders must look real, with the book placed in
beautiful real places (outdoors, a café, a lakeside seat) that people can
explore.

- **Approach: real photographed places, not hand-built sets.** A 360° photo
  of an actual location is used both as what you see behind the book and as
  the light that falls on it, so the book picks up that place's real colour,
  direction and softness of light, and the view can still be orbited.
- **First step shipped:** desk, bookstore, reading nook and outdoor are now
  lit by small captures of real places (Poly Haven, CC0, via the
  `@pmndrs/assets` package), loaded on demand.
- **What is still missing:** those captures are only 512 px wide, enough for
  light but far too soft to show as a place. Sharp backdrops need the full
  resolution originals, which the build environment is not allowed to
  download yet.
- **Studio, floating and shelf keep neutral generated lighting.** The studio
  capture put a grey sheen across the cover, and colour accuracy matters more
  there.
- **Planned once assets are reachable:** high-resolution places with the
  ground projected so the book sits on the real table or bench; scanned wood,
  stone and cloth; depth-of-field; bevelled edges; and a slower
  physically-accurate final render at download time on capable devices.

- **Cover finish** (matte, gloss, soft touch) changes how the printed
  surface catches light. Matte is the default because it shows colour most
  faithfully.
- **Hardcover boards now have rounded edges.** The spine is still flat.
- **The invitation card shrinks to a button on a narrow stage** so it no
  longer covers the book.

## Not yet verified

- Whether "Bookstage" clashes with an existing product name.
- Real-device performance on a budget Android phone. So far it has only been
  run in desktop headless Chrome with software rendering.
