# Desk Pet

A desktop pet that lives on top of your screen.
It walks around, can be picked up and thrown, and reacts when you click or rub it.
Clicks anywhere else go straight through to your other apps.

## Run it

```bash
npm install
npm start
```

A paw icon appears in the menu bar (Mac) or tray (Windows). Use it to change size, put the
pet to sleep, start at login, or quit. **Cmd/Ctrl + Alt + P** hides or shows the pet.

## Playing with it

| Do this | It does this |
|---|---|
| Click | Hops happily and says something |
| Rub the mouse back and forth over it | Gets happy ♥ |
| Drag | Picks it up by the scruff; it swings as you move |
| Throw (drag fast and let go) | Flies, bounces off screen edges, lands with a squash |
| Hold Ctrl and scroll on it (or pinch on a trackpad) | Bigger or smaller |
| Right-click | Menu |

## Pets included

- `mochi` - placeholder drawn in code (`"type": "procedural"`)
- `pip` - sprite-sheet demo (`"type": "sprites"`)
- `pip-still` - single-image demo (`"type": "image"`)

## Adding your own pet

Make a folder in `pets/` with your PNGs and a `pet.json`. Copy `pets/pip-still`
(one picture) or `pets/pip` (full animation) and change it.
See **[ART-GUIDE.md](ART-GUIDE.md)** for what images to make.

`pet.json` fields:

| Field | Meaning |
|---|---|
| `type` | `procedural`, `image` or `sprites` |
| `image` / `images` | (image) main PNG, plus optional per-state PNGs: `{ "sleep": "sleep.png" }` |
| `frame` | (sprites) size of one frame `{ "w", "h" }` |
| `states` | (sprites) `{ "idle": { "sheet", "frames", "fps", "loop", "cols"? } , … }` |
| `anchor` | Point in the picture where the feet touch the ground, in px (default: bottom centre) |
| `faces` | `right` (default) or `left` |
| `artScale` | Shrink or enlarge the art (e.g. `0.3` for a 400 px drawing) |
| `walkSpeed` | Pixels per second |
| `pixelArt` | `true` keeps pixels crisp |
| `lines` | Things it says in the speech bubble |

After editing, choose **Reload pet files** in the tray menu.

## Files

- `main.js` - window, tray, shortcut, saved settings
- `renderer/engine.js` - behaviour: states, physics, mouse
- `renderer/looks.js` - how the pet is drawn
- `tools/make-demo-sprites.js` - regenerates the demo art and tray icons
