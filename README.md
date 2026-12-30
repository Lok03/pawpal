# Desk Pet

A desktop pet that lives on top of your screen.
It walks around, can be picked up and thrown, and reacts when you click or rub it.
Clicks anywhere else go straight through to your other apps.

## Run it

```bash
npm install
npm start
```

## Playing with it

| Do this | It does this |
|---|---|
| Click | Hops happily and says something |
| Rub the mouse back and forth over it | Gets happy ♥ |
| Drag | Picks it up by the scruff; it swings as you move |
| Throw (drag fast and let go) | Flies, bounces off screen edges, lands with a squash |

## Files

- `main.js` - the window
- `renderer/engine.js` - behaviour: states, physics, mouse
- `renderer/looks.js` - how the pet is drawn
