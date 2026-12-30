# Art guide: pictures for your own pet

**Short answer: 2D PNG images with a transparent background.** The pet is drawn
flat on your screen, so even a 3D character ends up as 2D pictures. If your
character is a 3D model, render it to PNG frames (see "If you have a 3D model"
below).

You can start small and add more later. There are three levels, and the app
supports all three:

| Level | What you draw | What you get |
|---|---|---|
| **A. One picture** | 1 PNG of your character standing | The code squashes, bounces, tilts and flips it for every action. Works within minutes. |
| **B. A few poses** | 4–7 PNGs (one per pose: standing, sleeping, being held…) | Each action shows the right pose, still animated by code. |
| **C. Full animation** | One sprite sheet per action (frames side by side) | Smooth frame-by-frame animation. |

Not sure? **Start with Level A.** Upgrading later only means adding files.

---

## Rules for every image

1. **PNG with a transparent background.** No white box behind the character.
2. **Facing right** (or set `"faces": "left"` in `pet.json`). The app mirrors it to walk the other way.
3. **Whole body, feet at the bottom.** Leave a little empty space (5–10 px) around it, but not a lot.
4. **Size: 300–500 px tall.** It will show at about 100–150 px tall on screen. A larger drawing stays sharp on Retina screens. (Pixel art is the exception: keep it at its real pixel size and set `"pixelArt": true`.)
5. **The same size and position in every image.** If the standing picture is 400×400 with the feet at the bottom centre, all the others must be 400×400 with the feet in the same spot. Otherwise the pet jumps around when it changes pose.
6. **Clear outline and simple shapes** look best at small size. Fine details disappear at 120 px.

---

## The actions (states) the pet has

| State | When it happens | Level B pose idea | Level C frames |
|---|---|---|---|
| `idle` *(required)* | Standing around | Neutral, eyes open | 4–8 frames: breathing, a blink |
| `walk` | Wandering left/right | Mid-step | 6–8 frames: one full walk cycle |
| `sleep` | No one pays attention for 60 s | Curled up, eyes closed | 2–4 frames: slow breathing |
| `drag` | You pick it up with the mouse | Dangling, surprised | 2–4 frames: wiggling |
| `fall` | Thrown or dropped | Arms up / stretched | 1–2 frames (can reuse `drag`) |
| `land` | Hits the ground hard | Squashed | 3–5 frames, plays once |
| `happy` | You click it or rub it | Big smile, jumping | 5–8 frames, plays once |

Only `idle` is required. Any missing state borrows a similar one (for example
no `fall` → uses `drag`, no `drag` → uses `idle`).

---

## Level C: sprite sheet format

- One PNG per state, frames **side by side in one row**, every frame the same size.
  Example: 6 walk frames of 400×400 → `walk.png` is 2400×400.
- The first frame is on the left.
- Walk and idle should **loop smoothly** (the last frame leads back into the first).
- Set `fps` to the frame rate you drew it for (8–12 is typical).

Look at `pets/pip/` for a working example made in exactly this format.

---

## File names

```
idle.png    walk.png    sleep.png    drag.png
fall.png    land.png    happy.png
```

Plus, optionally:
- **Things it says:** a list of short lines for the speech bubble ("Hi!", "Feed me!"…). Any language works.
- **Personality:** `walkSpeed` changes how fast it walks.

---

## Ways to make the art

- **Draw it yourself:** Procreate, Photoshop, Krita (free), Clip Studio, or Aseprite for pixel art. Export each frame as PNG with transparency.
- **Hire an illustrator:** ask for a "desktop pet sprite sheet, transparent PNG, facing right, states: idle, walk, sleep, drag, happy, land" and give them this guide.
- **A photo of your real pet:** cut it out (remove the background) and use it as Level A. Looks surprisingly fun.
- **In code:** a simple shape (a round blob, a cat face) can be drawn in code like Mochi, with no images at all.

## If you have a 3D model (Blender, VRoid, etc.)

Render it to pictures:
1. Fixed camera, side or 3/4 view, character facing right, orthographic camera.
2. Transparent background (Blender: Render Properties → Film → Transparent).
3. Animate each action and render it as a PNG sequence at about 400×400 at 12 fps.
4. Join the frames of each action into one sprite sheet.

A toon / cel-shaded material with an outline usually reads better at small size than realistic shading.

---

## Please keep in mind

Use a character you made yourself or have the rights to. Fan art of an existing
character is fine on your own computer, but don't share or sell a pet like that.
