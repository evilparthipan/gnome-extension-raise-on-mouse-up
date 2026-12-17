# Raise

A GNOME Shell extension that raises windows on mouse-button release instead of
mouse-button press. This lets you drag and drop files from a background window
to the foreground window without raising the source window first, which is also
the default behavior on Windows.

## Development

Install dev dependencies (TypeScript type stubs for GJS / GNOME Shell):

```sh
npm install
```

## Build

```sh
npm run build
```

This produces `dist/raise-on-mouse-up@raise.shell-extension.zip`, containing only
the runtime files (`metadata.json`, `extension.js`, optional `prefs.js`,
`stylesheet.css`, `schemas/`, `locale/`).

## Install locally

```sh
gnome-extensions install --force dist/raise-on-mouse-up@raise.shell-extension.zip
gnome-extensions enable raise-on-mouse-up@raise
```
