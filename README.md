# Bookstage

Free, open-source 3D book mockups, made in your browser.

Drop your front cover and Bookstage builds your book as a real 3D object from
its trim size and page count. Turn it, light it, choose a shape for where you
are posting, and download. No account, no watermark, and your cover never
leaves your device.

**Live:** https://ishowkot.github.io/bookstage/

## Status

Early. Working today:

- Paperback and hardcover, built to the real trim size and spine width
- Front cover only, or your own spine and back, or a full print wrap sliced for you
- Auto-generated spine with title and author (Latin, Bangla, Devanagari via system fonts)
- Studio scene: backdrop colour, light direction, standing or lying flat, free orbit
- PNG (transparent or with backdrop) and JPG up to 3840 px

Planned next, in order: six more scenes (desk, bookshelf, bookstore table,
reading nook, floating hero, outdoor); dust jacket, tablet, phone, series
sets, finishes and foil; video export, launch-kit zip, Bangla and Hindi
interface. See [DECISIONS.md](DECISIONS.md) for the full plan and the
reasoning behind each choice.

## Run it locally

```sh
npm install
npm run dev
```

`npm run build` writes the static site to `dist/`. Pushing to `main` deploys
it to GitHub Pages through the workflow in `.github/workflows/deploy.yml`.

## Contributing

Issues and pull requests are welcome. All interface text lives in
`src/strings/`, one file per language, so a translation is one new file.

## License

MIT
