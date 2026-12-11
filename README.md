# Bookstage

Free, open-source 3D book mockups, made in your browser.

Upload your front cover and Bookstage builds your book as a real 3D object
from its trim size and page count, then puts it in a real place: a café, a
lake pier, a garden. Turn it, choose a shape for where you are posting, and
download. No account, no watermark, and your cover never leaves your device.

**Live:** https://ishowkot.github.io/bookstage/

## Status

Early. Working today:

- A first screen with one action: upload your cover
- Paperback and hardcover, built to the real trim size and spine width
- Front cover only, or your own spine and back, or a full print wrap sliced for you
- Auto-generated spine with title and author (Latin, Bangla, Devanagari via system fonts)
- Nine photographed places (360° captures from [Poly Haven](https://polyhaven.com), CC0) that light the book and can be turned, blurred and brightened
- Six built sets: studio, floating, desk, bookshelf, bookstore table, reading nook
- PNG (transparent or with backdrop) and JPG up to 3840 px

Planned next: dust jacket, tablet, phone, series sets, foil; video export,
launch-kit zip, Bangla and Hindi interface. See [NEXT.md](NEXT.md) and
[DECISIONS.md](DECISIONS.md) for the plan and the reasoning behind each choice.

## Run it locally

```sh
npm install
npm run places   # optional: downloads the photographed places (about 30 MB)
npm run dev
```

Without `npm run places` the places still work, on small low-detail
stand-ins. The files are not committed; the deploy workflow downloads them.

`npm run build` writes the static site to `dist/`. Pushing to `main` deploys
it to GitHub Pages through the workflow in `.github/workflows/deploy.yml`.

To add a place, add one line to `src/places.js` with a Poly Haven HDRI id.

## Contributing

Issues and pull requests are welcome. All interface text lives in
`src/strings/`, one file per language, so a translation is one new file.

## License

MIT
