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

## Files

- `main.js` - window, tray, shortcut, saved settings
- `renderer/engine.js` - behaviour: states, physics, mouse
- `renderer/looks.js` - how the pet is drawn
