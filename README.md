# Desk Pet

A desktop pet that lives on top of your screen.
It walks around, can be picked up and thrown, and reacts when you click or rub it.
Clicks anywhere else go straight through to your other apps.

<p align="center">
  <img src="assets/desk-pet-cartoon.png" width="260" alt="Cartoon desk pet character" />
</p>

## Run it

```bash
npm install
npm run build-helper   # Mac only: lets the pet sit on other windows
npm start
```

A paw icon appears in the menu bar (Mac) or tray (Windows). Use it to change size, put the
pet to sleep, start at login, or quit. **Cmd/Ctrl + Alt + P** hides or shows the pet.

### As a Mac app

```bash
npm run build-app
```

This installs **Desk Pet** in Applications. The app holds its own copy of the pet, so
quit it and run this again after changing code or pictures here.

## Companions and activities

Right-click Girl or Bunny Girl to try the new actions.

- **Helpers** opens group play. Try Follow me, Group hug, Hold hands, Hide & seek, Chase, Piggyback or Dance. Right-click a helper to see its personality or roll it up for eight seconds. Set six helpers to see all six personalities.
- **More → Little house** opens the room. Click the basket, TV, table, computer, toy box or sofa for sleep, dancing, dinner, the keyboard, a chase or a hug. Choose **More → Pack up** to close it.
- **Actions → Read a book** lets Bunny Girl and Girl turn pages. Both also pick from singing, dancing, reading and short naps in random order while idle. Adjust **How lively** to change the frequency or set it to zero to disable these routines. **Sound effects** enables gentle snores. With typing linked, a tap interrupts a spontaneous nap. Manual sleep lasts until you wake her.
- **Actions → Choose food** offers a carrot, ramen, burger, bubble tea, cake, watermelon or a cookie. Bunny Girl loves carrots and Girl loves cake. A helper delivers it when available. Grab the pet to interrupt the meal.
- **Settings → Type along with me** follows the Mac's aggregate key-down counter, sampled about 30 times per second. No characters or key identities are collected. Lit keys are decorative. Choose Off to stop sampling or Keep keyboard out to leave the keyboard on screen.
- **Settings → Dance with audio** is optional. It checks whether the default Mac audio output is running for several seconds. Videos and calls can also trigger a dance. It does not record sound. Quiet mode pauses both Mac activity helpers.
- **Settings → Friendship** tracks hearts locally. Click, pet, play and share meals to earn them. The crown unlocks at 30. Auto adds a nightcap between 11 pm and 6 am. Accessories appear during idle, typing, meals and singing.
- **Actions** includes Go fishing, Clean screen, Paper plane, Climb and Peekaboo. Climb needs a visible window within reach. Try Peekaboo after landing on a window. Fishing draws a line to the cursor and leaves the real cursor under your control.
- **Helpers** adds Tower, Ear slide, Football and Nap pile. Try three to six helpers. An intentional activity takes precedence over an automatic hug.
- **More → Pocket** holds up to 12 temporary file shortcuts. Drop files on Pocket or the pet. Show in Finder reveals the original. The shortcuts disappear when Desk Pet quits.
- Pocket's optional clipboard history keeps up to eight short text items in memory. It starts off and clears when disabled or when Pocket closes. Avoid enabling it when copying secrets. Screen sketch takes a screenshot only when requested and supports pen strokes, undo and copying the result. macOS may require Screen Recording access.
- Select a weather condition manually in Pocket with the Auto accessory. No location or online weather service is used. Visit switches displays directly. Automatic exploration is optional. Power changes can trigger short reactions.
- A focus timer in **More → Notes** shows progress above the pet. Finishing it triggers a celebration outside Quiet mode.
- The Mac typing helper uses aggregate activity only. Repeated Backspace reactions are limited to Desk Pet's own text fields. A longer typing session ends in a stretch. Twenty minutes of active typing can trigger a coffee break suggestion.
- Friendship and the last visit persist locally. Short reactions to throws and petting reset between sessions.

## Playing with it

| Do this | It does this |
|---|---|
| Click | Hops happily and says something |
| Double-click | Changes form (e.g. bunny ↔ girl), with a puff of smoke |
| Rub the mouse back and forth over it | Gets happy ♥ |
| Drag | Picks it up by the scruff; it swings as you move |
| Throw (drag fast and let go) | Flies, bounces off screen edges, lands with a squash |
| Put it down gently | Turns round |
| Put it down gently on top of a window | Sits on that window and moves with it |
| Put it down at the left or right screen edge | Hides with just the head peeking out; click to bring it back |
| Drag it past the edge towards another monitor | Moves to that screen, helpers too. Comes back if you unplug it |
| Hold Ctrl and scroll on it (or pinch on a trackpad) | Bigger or smaller |
| Hold Option/Alt and scroll over Bunny Girl or Girl | Rotate through nine full-body angles. Normal tracking resumes after two seconds without scrolling |
| **Right-click** | Menu of colourful pills: sleep, change form, petting hand, actions, helpers, ball form, More |
| **Middle-click** | Petting hand 🖐️: rub her head for hearts, press down to squash her (a helper pops out), push sideways to tilt her head, pull up to lift. Middle-click again to stop |

**Ball form**: she curls up into a ball. Click to bounce, double-click to unfold.

**Little helpers** hop around her:
- Click one to make it hop. Drag and throw it, and it knocks the others over like bowling pins.
- Drop one onto another to merge them into a bigger one. Double-click a big one to burst it.
- Drop one on her head or on another helper to stack them.
- Right-click one for: call back, slingshot (aim with the mouse, click to fire), sneeze (blows the others away), burst, or call all back.
- They nap around her when she sleeps, and one brings her plate at mealtimes.

**Her face is alive**: her eyes, then her head, follow the cursor when it moves nearby. When it
doesn't, she looks somewhere and holds it, tilts her head, blinks and flicks her ears.
Her head really turns to both sides, using the drawings in `views`.

**By itself** she:
- walks around, tilts her head, sometimes sings or flies;
- jumps up onto windows and sits on their top edge (falling off if the window closes or gets covered);
- looks back when the mouse goes behind her;
- yawns and naps on a cushion when you've been away for 3 minutes, and wakes when you come back;
- types along on a little keyboard when you type. It only counts key presses: which keys you
  press is never read.

She hides by herself when a full-screen app or video is in front.

**Quiet mode** (right-click → More, or the paw menu) is for videos and meetings: no sounds, and she
does nothing by herself. Your reminders still show. It ends when she restarts.

**Bedtime** (Settings): she says good night, then stops water and stretch reminders until 5:00.

**Calendar** (right-click → More → Calendar)

- Pick a day and choose **Add entry**. Leave the time blank for a dated note. Add a future time for a task with a reminder. The default is 15 minutes early and again at the scheduled time.
- **Timeline** lists open tasks including overdue ones, plus notes from today onward. Click an entry to edit or delete it. Check it off to stop future alerts.
- Keep Desk Pet running and visible to see reminders. Missed alerts appear when she returns. Dates use the Mac’s local clock. Entries are stored in the local Desk Pet state file and are independent of Apple and Google Calendar.

**Notes**:
- Up to 6 alarms. Type them naturally: `10m tea`, `15:00 meeting`, `every day 9:00 vitamins`, `每天 17:00 接放学`, `3pm call`, `明天下午3点 开会`, `半小时后 休息`.
- Up to 3 to-dos. Pin one to show it in a little cloud above her head.
- A focus timer with a countdown cloud.
- An end-of-workday countdown (Settings) in the last hour.

**Find files** (**Cmd/Ctrl + Alt + F**): searches file names in Desktop, Documents, Downloads,
Pictures, Movies and Music, and shows recent files by day. It runs on your computer only;
nothing is uploaded. The first time, macOS asks whether Desk Pet may read those folders.

**Settings**: character, size, number of helpers, how lively she is, window jumping, napping,
type along, sounds, reminders, full-screen apps, and starting at login.

### Forms

Add `"forms": ["bunny-girl", "girl"]` to each pet's `pet.json` to link pets as
forms of one character. Double-click switches to the next one.

## Pets included

- `mochi` - placeholder drawn in code (`"type": "procedural"`)
- `pip` - sprite-sheet demo (`"type": "sprites"`)
- `pip-still` - single-image demo (`"type": "image"`)
- `bunny-girl` and `girl` - two forms of one character (`"type": "image"`)

## Adding your own pet

Make a folder in `pets/` with your PNGs and a `pet.json`. Copy `pets/pip-still`
(one picture) or `pets/pip` (full animation) and change it.
See **[ART-GUIDE.md](ART-GUIDE.md)** for what images to make.
`npm run check-art -- bunny-girl` checks a pet's pictures.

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
| `live` | Where the head and eyes are in a picture, so they can move. One entry per pose; see the top of `renderer/face.js`. If you replace a picture, update its numbers |
| `views` | Pose heights in source pixels. Each pose has nine cropped PNGs in `views/<pose>/0.png` through `8.png`, ordered front, slight right, front-right, right, back-right, back, back-left, left, front-left. Ball form uses `ballSize` |

After editing, choose **Reload pet files** in the tray menu.

## Files

- `main.js` - window, tray, shortcut, saved settings
- `renderer/engine.js` - behaviour: states, physics, mouse
- `renderer/looks.js` - how the pet is drawn
- `renderer/face.js` - makes a flat picture turn its head, look around and blink
- `renderer/actions.js` - arms and hands for eating, singing and typing
- `renderer/helpers.js` - the little helpers
- `renderer/radial.js` - the right-click menu
- `renderer/props.js`, `renderer/sound.js` - cushion, plate, mic, wings and so on; sound effects
- `renderer/panels/` + `panel-preload.js` - Settings, Notes and Find files windows
- `lib/parse-time.js` - understands "10m tea", "3pm", "明天下午3点"; `lib/finder.js` - local file index
- `helper/windows.swift` → `bin/windows-helper` - tells the pet where other windows are (Mac only). It reads only window positions, never titles or content
- `tools/make-demo-sprites.js` - regenerates the demo art and tray icons
- `npm run test-time` - automated check of how typed reminders are understood
- `npm test` - automated check of forms, sitting on windows, edge peeking and the menu
- `npm run test-pocket`, `npm run test-companions`, `npm run test-calendar` - quick checks that need no window
- `npm run test-new` - automated check of helpers, poses, ball, menu, notes and panels
