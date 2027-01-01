# Contributing to Dynamic Music Pill

Thank you for your interest in contributing to **Dynamic Music Pill**!

Because this extension is published on [extensions.gnome.org (EGO)](https://extensions.gnome.org/extension/9334/dynamic-music-pill/), every pull request **must comply with the GNOME Shell Extensions Review Guidelines** and pass **Shexli** static analysis before it can be merged.

---

## Branches & Translations

- **`main`** — Primary development branch targeting **GNOME Shell 50–51**. Open feature and bug-fix PRs here unless your change is specific to older GNOME versions.
- **`gnome45-49`** — Compatibility branch for **GNOME Shell 45–49**.
- **Translations** — Translations are managed on [Hosted Weblate](https://hosted.weblate.org/engage/dynamic-music-pill/).
  - In code PRs, wrap user-facing strings with `_('...')` and **do not** manually edit `po/*.po` or `locale/**/*.mo` files — GitHub Actions updates `po/messages.pot` and compiles `.mo` files automatically.

---

## GNOME Extensions (EGO) Review Guidelines

All contributions must follow the official GNOME extension standards:

- **[GNOME Shell Extensions Review Guidelines](https://gjs.guide/extensions/review-guidelines/review-guidelines.html)**
- **[GJS Extensions Documentation](https://gjs.guide/extensions/)**

### Key Rules to Keep in Mind

1. **Strict Lifecycle Cleanup (`enable()` / `disable()` / `destroy()`)**
   - Do not create objects, connect signals, start timers, or modify GNOME Shell state at module top-level or in `constructor()` before `enable()`.
   - Everything created or connected in `enable()` must be completely undone in `disable()` / `destroy()`:
     - Disconnect all signal handlers (`disconnectObject(this)` / `disconnect(id)`).
     - Remove all `GLib.timeout_add*()` / `GLib.idle_add()` sources and clear their IDs.
     - Cancel all `Gio.Cancellable` and `Gio.FileMonitor` instances.
     - Abort any `Soup.Session` instances and destroy all created `St` / `Clutter` actors.
   - The extension must survive repeated **disable → enable** cycles and **lock screen → unlock** transitions cleanly without leaks or errors.

2. **No Synchronous File I/O in Shell Code**
   - Never use synchronous file I/O such as `GLib.file_get_contents()` or `Gio.File.load_contents()` in `extension.js` or `src/` (which run inside the GNOME Shell compositor process and will freeze the desktop).
   - Always use asynchronous GIO APIs (`file.load_contents_async()`, `file.replace_contents_bytes_async()`, etc.) with a `Gio.Cancellable` cancelled on `destroy()`.
   - *(Synchronous file I/O is only acceptable in `prefs.js`, which runs in a separate GTK4 process.)*

3. **No Excessive Console Logging**
   - Use `console.debug('[Dynamic Music Pill] ...')` for diagnostic and recoverable error logs instead of ungated `console.log()`, `console.warn()`, or `console.error()` calls.
   - EGO / Shexli flags files with more than 5 ungated `console.log`/`warn`/`error` calls (`EGO-A-004`).

4. **Strict Separation Between Shell and Preferences**
   - Never import `Gtk`, `Gdk`, or `Adw` in shell code (`extension.js` or `src/` outside `src/prefs/`).
   - Never import `Shell`, `St`, `Clutter`, `Meta`, or `resource:///org/gnome/shell/...` in `prefs.js` or `src/prefs/`.

5. **Clean Packaging & Sensitive APIs**
   - Never commit `schemas/gschemas.compiled`, minified/obfuscated code, or unused binaries.
   - Any use of clipboard access, subprocesses, or network requests must be strictly necessary, safely cleaned up, and explained in your PR description.

---

## Required Static Analysis: Shexli

[extensions.gnome.org](https://extensions.gnome.org/) automatically runs **[Shexli](https://pypi.org/project/shexli/)** on every uploaded release. **Run Shexli locally before opening a pull request.**

### Install Shexli

Requires **Python 3.12+**:

```bash
pip install shexli
# or isolated with pipx:
pipx install shexli
```

### Run Shexli

From the root of the repository (or against a packaged `.zip`):

```bash
shexli .
```

Optional machine-readable JSON output:

```bash
shexli . --format json
```

### Expected Result

- **0 `error` findings**
- **0 `warning` findings**
- No new `manual_review` findings without a clear justification in your PR description.
  *(Note: `EGO-A-005` on `src/uiExpandedPlayer.js` for the existing Recently Played clipboard-copy feature is an expected `manual_review` notice.)*

---

## Local Testing on GNOME Shell

1. **Compile GSettings schemas locally** (required for local testing, **do not commit** `schemas/gschemas.compiled`):

   ```bash
   glib-compile-schemas schemas/
   ```

2. **Install or symlink** the repository into `~/.local/share/gnome-shell/extensions/dynamic-music-pill@andbal`.

3. **Test in a nested Wayland session** (recommended so you don't disrupt your main session):

   ```bash
   dbus-run-session -- gnome-shell --nested --wayland
   ```

4. **Monitor logs for runtime errors or warnings:**

   ```bash
   journalctl -f -o cat /usr/bin/gnome-shell
   ```

   Also open the Preferences window (`gnome-extensions prefs dynamic-music-pill@andbal`) and verify there are no GTK/GJS errors when changing settings.

---

## Pull Request Checklist

Before submitting your PR, please verify:

- [ ] Code follows the [GNOME Shell Extensions Review Guidelines](https://gjs.guide/extensions/review-guidelines/review-guidelines.html).
- [ ] `shexli .` passes with **0 errors** and **0 warnings**.
- [ ] Tested on GNOME Shell (including **enable → disable → enable** and opening Preferences) with no journal errors.
- [ ] All signals, timers, file monitors, `Cancellable`s, and actors are cleaned up on `disable()` / `destroy()`.
- [ ] No synchronous file I/O added in `extension.js` or `src/`.
- [ ] No `schemas/gschemas.compiled` or manually edited `locale/*.mo` files included in the commit.
- [ ] PR description clearly explains what changed, why, and how it was tested.
