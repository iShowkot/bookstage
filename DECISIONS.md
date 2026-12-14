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
| First screen | The tool is the homepage. It opens on the sample book in a real place with one button, upload; the controls appear after that. |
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

## Real places

- **Nine photographed places**: café, restaurant, reading room, lounge, lake
  pier, lakeside, garden, park, harbour at night. All are Poly Haven
  360° captures (CC0); each id was checked against polyhaven.com.
- **The files are downloaded at build time, not committed.** `npm run places`
  fetches each place and writes a 1k HDR for light, a 4k and a 2k WebP
  backdrop, and a thumbnail. The deploy workflow runs it and caches the
  result. This keeps the repository small, and it is also the only route
  available: the build environment cannot reach Poly Haven.
- **2k backdrop first, 4k only on a fast connection, no 8k.** Measured on the
  live site from Dhaka: a 1 MB backdrop took over a minute on a slow
  connection, and the original 1.3 MB lighting file about a minute. The
  lighting file is now averaged down to about 100 kB at build time, the 2k
  backdrop (about 200 kB) loads first, and a place appears in a few seconds.
  The backdrop is out of focus anyway, as a portrait lens would render it.
- **A place is shown only once it has fully arrived.** Until then the previous
  scene stays and the chip pulses.
- **Exposure is set for the sunlit side in direct sun**, and the cover's
  mirror-like sheen is turned down in places, after both washed out covers in
  the first live review.
- **The book rests on a small built surface** (round wooden table, slatted
  table or stone slab) in front of the photograph, rather than on the
  photograph's own ground. A 360° capture is taken from standing height, so
  projecting its floor would put the book on a pavement.
- **Light is read from the photograph.** On load the tool finds the brightest
  source, how much of the light it accounts for, and the overall brightness.
  From that it sets the shadow's direction, softness and strength, and the
  exposure. No place is tuned by hand, so adding one is a single line.
- **The light is white-balanced and partly desaturated; the backdrop is not.**
  Open shade is blue and lamp light is orange. Left alone the cast lands on
  the cover. Colour accuracy of the cover wins over strict physical truth.
- **The shadow is caught by an invisible layer** and the shadow light adds no
  brightness, so the sun in the photograph is not counted twice.
- **Three controls per place**: turn the place, background blur, brightness.
- **Stand-ins.** Where the files are missing (fresh clone, failed download)
  each place falls back to a 512 px capture, shown heavily blurred, and the
  Adjust sheet says so.
- **The built "outdoor" bench scene is removed.** The photographed places
  replace it.

## Interface rework

Reviewed with three lenses (evidence of real behaviour, Rams and usability
heuristics, an accessibility-first checklist). What was wrong:

- The one action that matters, adding a cover, was a small card in a corner
  competing with about twenty always-visible controls.
- Three separate navigation systems (tabs, scene strip, view pills) and four
  "Choose" buttons before anything had happened.
- Download, the goal, was hidden in the third tab.
- On phones the stage got 40% of the screen and most controls sat below the fold.

What changed:

- **First screen: the picture and one button.** The sample book stands in a
  real place, with a headline and "Upload your cover". A quiet text link
  lets someone without a file at hand try the sample; published guidance on
  first-use screens consistently favours a way in that needs no upload. It
  is one line in `index.html` if it should go.
- **The first place loads after first paint** and is skipped when the browser
  asks to save data.
- **One dock, in the manner of Google's Flow**: a floating rounded bar on a
  near-black canvas. Places on top; underneath, four steps left to right in
  the order people work: Cover, Book, Adjust, Download. Each opens one sheet.
  Everything else is hidden until asked for.
- **The sheet never covers the book.** On wide screens it sits at the side and
  the stage moves over; on phones it rises above the dock and the stage
  shrinks.
- **Spine, back and print wrap are folded away** under one line; most people
  only have a front cover.
- **Touch targets are at least 44 px**, inputs are 16 px so iOS does not zoom,
  focus rings are kept, motion respects the reduced-motion setting.
- **Type is Google Sans Flex** (open licence), served from the site itself, so
  no request goes to a font service. Bangla and Devanagari use system fonts.
- **Neutral greys stay.** The look moved from warm grey to Flow's cooler
  near-black, still with the book as the only coloured thing on screen.

## Photo shots (composed photographs)

Agreed 12 Dec 2026, after the first places went live: a blurred 360° backdrop
behind a book on a table is one direction and stays, but it is not the
"worth sharing" picture. The second direction is a composed photograph: the
book lying in real grass, standing among falling petals, on a flight of
steps, on a lakeside seat.

- **Two kinds of scene, side by side.** Places and studio sets can be turned
  and recoloured freely. Photo shots have a fixed camera and light, and are
  for the best-quality picture.
- **Each shot is built offline and rendered at photograph quality.** Scenes
  are assembled in Blender from Poly Haven scans (CC0) and rendered with
  Cycles by the Shots workflow on GitHub's machines. Source is `shots/` on
  the `shots` branch; results land on the `shots-renders` branch.
- **The writer's book is still real 3D, drawn live in the browser** into the
  rendered picture. Each shot ships a plate (the place without a book, with
  its shadow), a front layer with a book-shaped hole (grass and petals that
  cross the book), a shading map (what the surroundings do to the light on
  the book), the picture's own film response as a lookup cube, a small sky
  with the sun split out, and the camera as numbers.
- **Two gates per scene.** Look gate: finished stills are approved as
  photographs before any browser work. Match gate: the browser's picture of
  the sample book must be indistinguishable from the offline render of it.
  First measured result (standing in grass, 60% size): the cover differs by
  2 to 6 levels out of 255.
- **Any trim size up to 160 x 235 mm rests in the same spot**; larger books
  are scaled to fit. Standing books share a bottom edge, lying books a centre.
- **A shot downloads at the size it was rendered**, 1440 x 1800.
- **Shots appear on the site only when complete.** The deploy prepares them
  from `shots-renders` and skips any that are missing layers.
- **First scene: a book in field grass with blossom petals**, three views
  (standing, close, from above). Chosen because it is the hardest case.

## Photo and 3D, as two kinds of picture

Agreed 12 Dec 2026, after the first photo shots went live and the interface
became hard to follow: one strip held photo shots, places and studio sets,
and the same buttons did different things in each (Adjust opened an empty
sheet in a photo; the view buttons and frame sizes vanished).

- **The first choice in the dock is Photo or 3D.** Photo: finished scenes,
  fixed camera, best quality. 3D: places and studio sets you can turn and
  recolour. Each shows only its own scenes and only the buttons that work:
  Photo has Cover, Book, Download; 3D adds Adjust and the view buttons.
- **The switch is hidden where no photos are on the server**, and the tool is
  3D only.
- **The first screen opens on a photo** where there is one: the picture beside
  the headline on wide screens, above it on phones. Otherwise the 3D café.

## Falling petals and video

- **Petals in the air are drawn live, not baked.** The rendered layers keep
  only petals at rest. The browser draws the rest with the shot's own camera,
  sky, sun, film response and lens blur, hidden where they pass behind the
  book, some coming to rest on a book lying flat. Frozen they are part of a
  still; running they are the video. Chosen over rendering every frame
  offline: one full-size frame with its layers took 46 minutes.
- **Still or Petals falling** sits on the picture, where the view buttons sit
  in 3D. Falling is the default unless the visitor's device asks for reduced
  motion.
- **Video: 6 seconds, 1080 x 1350 (Instagram portrait), 30 fps, H.264 MP4**,
  made on the writer's device with WebCodecs. Where that is missing it plays
  in real time into MediaRecorder (MP4 on Safari, WebM elsewhere).
- **Music: four public-domain piano recordings** (Satie, Gymnopédie No. 1;
  Chopin, Nocturne Op. 9 No. 2; Schumann, Träumerei; Beethoven, Moonlight
  Sonata I), offered as Calm, Romantic, Dreamy, Moody, plus None. Only
  recordings Commons itself lists as public domain or CC0 are used, because
  the performance must be free too, not just the composition; the build
  checks this every time and skips any track that fails. Excerpts are cut to
  6 seconds with fades at build time and stored as AAC, so the browser packs
  them into the MP4 without encoding audio itself.
- **Large blurs are computed at half or quarter size.** Same picture, about
  three times faster.

## Bookshelf neighbours

- **Well-known books, by language**: English, Bengali and Hindi sets of
  classic titles with their authors, starting in the browser's language.
- **Only titles and authors are used, in a spine design of our own.**
  Publishers' cover designs are copyrighted artwork and are not reproduced.

## Not yet verified

- Whether "Bookstage" clashes with an existing product name.
- Real-device performance on a budget Android phone. So far it has only been
  run in desktop headless Chrome with software rendering.

## Photo navigation and effects (Dec 2026)
- The strip shows one chip per photo scene (Grass). Its angles (Standing, Close, From above) are buttons on the photo itself, like the 3D views. Each scene remembers the angle last looked at. More scenes add chips, not rows of variants.
- Photo mode's dock is Cover, Book, Effects, Download (Effects takes Adjust's slot; Adjust is 3D only).
- One effects engine (src/effects.js) replaces the petals layer: petals, leaves, snow, rain, light motes, or none. Amount and wind sliders. Every particle is 3D in the scene's own space, lit by its sky and sun, developed through its film, blurred by its lens; petals and leaves land on a lying book; rain is drawn as the streak a 1/50 s shutter would see. With no effect, the play button and Video type are hidden.

## Your photo (Dec 2026)
- A third kind of picture beside Photo and 3D: the writer uploads a background, drags the book onto it (scroll or pinch to size), sets turn, light side and shadow in a Place step, and adds any effect. Stills save at the photo's size (long side up to 2400 px); video keeps the photo's shape with its short side 1080 (long side at most 1920).
- Honest limit: this is a composite, not a re-photograph. Nothing is known of the photo's camera or light, so the book gets a 30° camera at its own height, light tinted by the photo's average colour, exposure from its brightness, and a soft contact shadow. The finished Photo scenes stay the high-quality route.

## Effects beside the scene; a livelier grade (Dec 2026)
- Mapping: what falls in the picture is chosen right beside the scene it falls on, in one row: [Grass] | In the air: Petals, Leaves, Snow, Rain, Light motes, None, then a pinned tune button for Amount and Wind (a small popover). The Effects dock step is gone; photo mode's dock is Cover, Book, Download. When there are more scenes, the scene chip can become a dropdown without changing the row.
- The grass renders read flat and olive through the film curve. src/grade.js adds a look on top: midtone lift, gentle S-curve, olive to fresh green on lit grass only, lavender to blossom pink. The photograph and the effects get the full grade; the writer's book gets brightness and contrast only, so cover colours stay true. A writer's own photo is never graded.

## Gallery first, then one scene (Dec 2026)
- After evaluation (18 controls at once, a Photo/3D/Your-photo switch that described the engine, editing that hid the picture) the tool was rebuilt around how people think: cover → see it somewhere nice → pick → tweak → save.
- Gallery: after the cover is in, the writer's own book in every place, as a scrolling grid (photographed scenes first, then "Your own photo", then 3D places and sets). Photographs compose at once; 3D places render one at a time as their tiles scroll into view, showing the bare place until then. The cover chip ("Sample cover · Use my cover") sits at the top.
- Scene view: the picture large; back to All places, its name and Save in the top bar; one panel (right on desktop, below the picture on phones, never over it) with the tabs that apply, always in the same order: Falling (round bubbles, like filters, with amount and wind), Move book (own photo), Scene (3D), Cover, Book.
- Save: a small menu that leads with what you'll get (Save video when something falls, Save picture), music under the video, everything else under More options.

## One place at a time (Dec 2026)
- The gallery-first flow was overwhelming: sixteen pictures before the first look. Now the writer lands in one place (the strongest, In the grass with petals falling) and flips through the others with arrows on the picture, a swipe on photographs, or the keyboard. A counter ("2 of 16") under the place's name says there is more without listing it. A one-time hint ("Swipe for the next place") shows until the first flip.
- Order: grass, café, bookshelf, desk, lake pier, reading nook, lakeside, reading room, studio, then the rest; their own photo is the last stop once they have one.
- Under the picture, a strip of small circles (the current one ringed, a + for their own photo) lets them jump. The "All places" grid was removed: not needed once flipping and the strip exist.
- One column on every screen size, phone and desktop alike: top bar (all places, name and count, Save), picture, strip, panel. 3D places load only when visited and get their own small picture in the strip once seen.
- Controls kept compact so the picture leads: the panel is as tall as its contents (capped), amount and wind share one line, smaller view row, strip and bubbles; the view choices sit in a labelled row under the picture (not on it, where they read as part of the photo). The source link is only on the first screen and footer.
- Bookshelf: one mixed shelf of English, Bengali, Hindi and Japanese classics; the language choice is gone. Real first-edition covers (public domain, pre-1931) are being looked into; modern editions' covers are publishers' copyright and are not used.
- Real covers on the shelf: first editions old enough to be public domain, from Wikimedia Commons (scripts/fetch-covers.mjs, licence checked on every build): Sōseki's own 1914 Kokoro, Akutagawa's 1917 Rashōmon, The Great Gatsby 1925, Nazrul's Agnibeena 1922 (cover by Abanindranath Tagore), with Dracula, Alice, The Time Machine, Gitanjali and I Am a Cat fetched as spares. They stand face out among the spines. No Hindi first-edition cover on Commons is clearly public domain worldwide yet (the scans carry later-edition covers), so Hindi books appear as spines only.

## The editor (Dec 2026)
- After several attempts (gallery, flipping with a strip, toolbar and tray, a feed), the layout is a classic editor: one place at a time in a large picture, and a panel that never changes size: fixed on the right on desktop, the lower half of the screen on phones. Its sections are always open, in the same order, and scroll inside the panel: Place (a small grid of every place), View, Falling (photos and own photo) or Scene (3D), Move book (own photo), Cover, Book. Sections that don't apply to a place are left out; nothing opens over the picture. Save is pinned at the foot of the panel and says what it will save (video when something is falling); a small button beside it opens music, size and file type.
- One icon style for the effects (line icons, no emoji). Sliders are a thick rounded track that fills to its value, with a slim handle, labels on the left at a fixed width.

## Phones (Dec 2026)
- Goal: a free app on the stores, once it is good enough. Phones first.
- Measured on the live site: about 0.7 MB to the first screen, under 40 KB to enter, about 0.6 MB per 3D place on a desktop (phones skip the 4K backdrop already).
- A photo scene is composed at about screen size for viewing and again at full size only when a picture or video is saved: on a slowed phone-like setup 0.75 s instead of 2.5 s, a quarter of the pixels, far less graphics memory.
- The grass foreground layers are recompressed at build (30-46% smaller, no visible change). Phones with 4 GB of memory or less draw the 3D stage at 1.5x instead of 2x.
- Not yet measured on a real phone.
- Interface in English, Bengali and Hindi (src/strings/bn.js, hi.js). Picked from a saved choice, else the browser's languages, else Bengali on Bangladesh time, else English. A small switch on the first screen; changing it reloads the page.
- Studio sets get real thumbnails in the Place grid: drawn with the writer's book, one at a time, while a photo scene is on screen and the 3D stage is idle. They download nothing. Redrawn after the cover changes.
- Installable: web app manifest with icons (scripts/make-icons.mjs, from the favicon mark; maskable version for Android), Apple home-screen tags, and a service worker (public/sw.js) that keeps whatever has been opened for offline use. The page is network-first, everything else is kept on first fetch; each deploy stamps its own cache name so phones drop old files. Chrome reports it installable; the first screen loads offline.
- Saving on phones goes to the share sheet (Save to Photos, or straight to Facebook, WhatsApp, Messenger); elsewhere, or if the phone declines, a normal download.

## Turning the grass (Standing view)

People expect every place to turn like the 3D ones. A finished photograph can't be redrawn live at the same quality, so the Standing view on the grass was rendered from 13 camera positions, 15 degrees apart, walking 180 degrees round the book (page edges to spine). Dragging sideways shows the nearest frames, composed small with the writer's book, dissolving into the next across the middle of each step; letting go settles on the nearest angle and draws it at full size with the falling petals. The frames (about 5 MB) load only on the first drag. Close and From above turn too. The close view keeps one camera distance for every angle (the closest that holds the whole book in frame from all of them), so the book doesn't grow and shrink; it opens on that framing so the first drag doesn't jump. On turning views the book's surface is calmer and more matte: walking round a book in sun passes the angle where the sun mirrors off the cover, and a mockup's cover has to stay readable.

The front layer is now drawn only over the writer's book: elsewhere the plate shows the same place, and the larger hole left for any book traced a faint seam above shorter books.

## Morning in bed

The 3D places' tables looked like a game next to the rendered grass, and what authors share most is the cosy scene: a blanket, a hot drink, warm light. So the first rebuilt place is a morning in bed: a rumpled cream linen duvet (cloth-simulated drape, sculpted creases, flattened where the book's weight rests), an oatmeal knitted throw with a rolled edge, tea in a porcelain cup on a carved wooden plate (Poly Haven scans), low morning sun from a window. Colours are chosen, with only the weave taken from the fabric scans, because the scans' own colours read cold. The framing came from a study of six compositions; Showkot chose the flat lay with the book centred (E). Nothing falls there by default, and each photo place now always opens with its own falling effect.
