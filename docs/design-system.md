# The design system

What the interface is made of, and the rules that keep a screen added in phase 9 looking like a screen
added in phase 5.

The gallery at `/dev/components` is the drawn version of this file. This document defines the reusable
visual system; the gallery and screenshot tests show and guard its implementation.

The design system and approved mockup describe reusable and global visual contracts. Product code should
follow them. When a reusable component contract or approved global visual pattern materially changes,
update the implementation, this document, the current approved mockup, and relevant visual tests together.

Ordinary screen-level composition, placement, spacing, or copy adjustments that stay within existing
design-system rules do not require updating this document or the approved mockup. If user-visible copy
changes, update the i18n catalogues and regenerate `docs/copy-audit.md` when required.

`Design systems/neuron-visual-system current.html` remains historical and is not edited.

Direction: restrained technical minimalism, dark by default, mobile first. One accent, one signal hue,
two font weights, and depth that comes from the layer a thing sits on rather than from shading every
control.

---

## Tokens

Two layers, in `packages/config/tokens.css`. That file is the only place in the repository where a
colour value may be written.

**Layer 1 is raw.** Numbered neutrals, one accent ramp, one signal hue, the spacing steps, the type
scale, the durations. A palette with no opinion about where anything is used. Nothing outside the token
file may name one.

**Layer 2 is semantic.** Every name says what the value is for. This is the whole vocabulary a
component speaks, and it is why the light theme is a thirty line override rather than a second
stylesheet.

`scripts/check-design-tokens.mjs` runs in `pnpm lint` and fails the build on a colour literal, a
spacing value off the scale, a raw duration, or a raw token name in a component.

### What each semantic name means

**Surfaces**, in the order of the depth ladder. Never skip a rung, and never nest a card in a card.

| Token                      | Utility             | Means                                                          |
| -------------------------- | ------------------- | -------------------------------------------------------------- |
| `--bg-canvas`              | `bg-canvas`         | The page. Everything sits on this                              |
| `--surface-sunken`         | `bg-sunken`         | A well: something belonging to the screen rather than on it    |
| `--surface-card`           | `bg-card`           | A block of content on the canvas                               |
| `--surface-raised`         | `bg-raised`         | A card being hovered or pressed                                |
| `--surface-input`          | `bg-input`          | A field, which is a hole rather than a slab                    |
| `--surface-selected`       | `bg-selected`       | The chosen cell in a group: the tab bar's pill                 |
| `--surface-floating`       | `bg-floating`       | The translucent tint of a bar or a toast                       |
| `--surface-floating-solid` | `bg-floating-solid` | The same layer with no blur. The fallback, and the `off` level |
| `--surface-folder-glass`   | —                   | A denser organizational tint over the shared collection glass  |
| `--surface-sheet`          | `bg-sheet`          | A sheet or a panel over a scrim, which can be sheerer          |
| `--surface-nested`         | `bg-nested`         | Glass inside glass, which is opaque by rule                    |
| `--skeleton`               | `bg-skeleton`       | The shape of content that has not arrived                      |
| `--scrim`                  | `bg-scrim`          | Flat colour behind a sheet. Never blurred                      |

**Text.** The utility prefix supplies the role, so `--text-secondary` is `text-secondary`.

| Token              | Means                                                              |
| ------------------ | ------------------------------------------------------------------ |
| `--text-primary`   | The words themselves                                               |
| `--text-secondary` | Explanation, and anything read after the primary line              |
| `--text-tertiary`  | Captions and counts. **Banned on glass**, see Accessibility below  |
| `--text-disabled`  | A control that cannot be used. Not content, and does not meet AA   |
| `--text-accent`    | A link, a text action, and a number worth noticing                 |
| `--text-on-accent` | A label on the accent fill. White in both themes                   |
| `--text-error`     | What went wrong. The signal hue appears here and in nothing larger |

**Borders**: `--border-subtle` (a hairline between things that belong together), `--border-default` (a
field at rest), `--border-strong` (a field being hovered, and the sheet grabber), `--border-glass` (the
rim of a floating layer), `--border-accent` (a focused field; the same value as `--text-accent`).

**Fills**, which a control paints rather than a surface: `--fill-accent` and `--fill-accent-hover` (the
one primary action), `--fill-accent-quiet` (the background of a due chip), `--fill-neutral` and
`--fill-neutral-hover` (a quiet action), `--fill-error-quiet` (a slipping chip), `--fill-switch-off`,
`--fill-seg-thumb`, `--track-rail`.

**Focus**: `--focus-ring` is two pixels of accent at two pixels of offset; `--focus-halo` is the five
pixel glow behind it. The ring is instant and the halo fades over `--dur-1`.

**Elevation**: `--elev-1` a card, `--elev-2` a card being hovered, `--elev-3` chrome, `--elev-4` a
sheet. `--glass-rim`, `--glass-depth` and `--glass-edge` are the three parts of the glass edge.

### Scales

Spacing, 4px base: **4, 8, 12, 16, 20, 24, 32, 40, 56, 72, 96**. The number in the utility is the
pixel value, so `p-16` is sixteen pixels.

Three more numbers exist as sizes rather than as rhythm, and the linter allows them only for that:
**44** (nothing tappable is smaller), **48** (a screen's own action), **52** (a dense note row).

Radius: **8** a chip, **12** a control, **18** a toast, **24** a card and the tab bar, **34** a sheet's
top corners, plus `full`.

Type: **12, 13, 14, 15, 17, 20, 24, 32, 44, 56**. Line height rises as size falls, and 44 and 56 are
numbers and one-word screen titles only. Body copy never goes below 14, and 12 is for mono labels and
counts. Letter spacing tightens only above 20, never on body text.

Weights: **400 and 600**. There is no third. Contrast comes from size and colour.

Motion: **`--dur-1` 90ms** a control changing state, **`--dur-2` 160ms** a reveal or a toast,
**`--dur-3` 240ms** a screen change or a scrim, **`--dur-4` 340ms** a sheet rising. Curves:
`ease-enter` arrives and settles, `ease-exit` leaves quickly, `ease-inout` changes on the spot,
`ease-inout` also governs switch knobs and travelling selection pills, without overshoot.

### The logo

A letter N whose diagonal is a chain of three off-white dots that grow as they fall, ending in a blue
dot at the foot of the right stem. `apps/web/scripts/icons.mjs` draws every copy from one description
and the three `--logo-*` tokens, so nothing in `apps/web/public/` is edited by hand: run
`pnpm --filter @neuron/web icons` and commit the output.

- `icon.svg` and the PNGs (192 and 512 for the manifest, 180 for the iPhone home screen) are the full
  mark. The PNGs are full-bleed squares because iOS and Android cut their own corners, and the mark
  stays inside the central circle of 80 percent that a maskable icon may be cropped to.
- `favicon.svg` is the browser tab. It is drawn on a 16 unit grid with stems two pixels wide and a blue
  dot four pixels across, because the full mark's thin stems and separate dots blur together at 16
  pixels.
- The logo keeps its colours in both themes, and its blue is brighter than the interface accent so the
  dot still reads at tab size. The interface uses none of the three.

---

## Typography

One family: the platform's own interface face. SF Pro on an iPhone and a Mac, Segoe UI Variable on
Windows, Roboto on Android. Optical sizing, hinting and Cyrillic are already tuned for reading on a
phone, it costs zero bytes, and it is the reason system apps feel settled rather than designed.

Nothing is downloaded, so there is no `font-display`, no swap, and no reflow when a face lands late.

Numbers keep their own family. Every count, interval and code is set in the mono stack and marked
`data-numeric`, which also makes it tabular, so a count going from 9 to 10 does not move the row it
sits in.

Components name a role rather than a family: `font-ui`, `font-display`, `font-reading`, `font-mono`.
All four resolve to the same stack today. The mockup's second option sets the words in a reading serif,
and switching to it is two lines in `tokens.css` and nothing anywhere else.

**Every field is 16px**, which is not a step on the scale. Below sixteen, iOS Safari zooms the page the
moment a field is focused and never zooms back out, and the whole app is left at about 110% and
scrolled sideways. It is a platform rule rather than a design decision, `--text-16` says so where it is
defined, and `tests/keyboard.spec.ts` fails if any field drops below it.

---

## Component inventory

Everything the interface is built from. A new component needs a written reason and all seven states
before it ships.

**Action** (`ui/button.tsx`). `primary`, `quiet`, `text`, `destructive`. One primary per screen; two
accent fills on one screen is a bug. Destructive is a slab shaped like `quiet` with the label in the
signal hue: it is never a filled red button, because a filled red button is a large area of the signal
hue and the hue exists for error text, but it was a word in a sentence and the two places it appears
are the last action in a dialog about deleting an account and the last action in a dialog about turning
off the second factor. Both read as a line of red text that happened to be there rather than as the
button that finishes, and one of them is irreversible. States: default, hover, active, focus, disabled,
loading, and the destructive tone. Forty four tall at the smallest, forty eight when it fills the width
of a form. A decision shows its hierarchy: the main choice is a `quiet` slab and the alternatives are
`text` actions beside it, so the eye finds the one to press first. A card whose actions are all `text`
reads as stray links, and a row of identical slabs hides which one matters; the owner rejected both in
Settings (November 2026). Labels name the outcome and its object ("Keep my name", "Copy my version",
"Stop sending these answers"), and use the real name when one is known ("Keep “Verbos”"). A link that
has to be an `<a>`, such as a prepared file's download, takes `buttonClassName` and `data-tone` so it
looks and answers like the variant it stands for.

**Field** (`ui/input.tsx`, `ui/textarea.tsx`, `ui/select.tsx`, `ui/range.tsx`, `ui/form-field.tsx`).
Text, textarea, select, range, and the code field, which is one field and not six boxes. `FormField`
carries the label, the hint, the error and the `aria-describedby` wiring. The password strength bar is
a `Progress` passed to `FormField` as `after`.

**Choice** (`ui/segmented.tsx`, `ui/switch.tsx`, `ui/checkbox.tsx`). Segmented replaces radios
everywhere and is for two or three options; it is native radio inputs, so the arrow keys are the
browser's own, and the thumb travels on `transform`. A switch is a capsule and a white disc. A
checkbox is a whole row whose state is that same switch at its end: checkbox semantics, including the
partial state a Folder needs, drawn with the control Settings already uses for yes and no. Partial
stops the knob half way on the unfilled track, so it cannot read as on. There is no separate checkbox
mark: a fill framed by a white ring read as a radio bullet at twenty pixels, and a tick read as a form.

**Row** (`ui/row.tsx`). `Row` is a deck row, a settings row, or anything with a title, a subtitle and
something at the far end. `TreeRow` and `TreeChildren` are the deck tree: indentation and a hairline,
never a second noun. `DenseRow` is a note in a list of five hundred: two lines, 52px, no avatar and no
icon. The word (15, primary) and its meaning (14, secondary) are what the learner reads, so both are
set to read at a glance. A list that spans Decks or dates adds a third line at 12 in tertiary and
grows to 72px: where the Note sits (`detail`), then the day it was added or changed (`stamp`, no time
of day; the full stamp is its tooltip). A long path truncates, the date never does, and the line never
widens the list. It is part of the row's surface and press, never a strip under it. A pressable row
is a button, and its focus ring is inset so a group's overflow cannot clip it.

**Page header** (`ui/page-header.tsx`). Every screen's head, in one order: Back and the screen's
actions on one row, the title on its own row, then a location line only when Back does not already
say where the thing is, then at most one line of description. A screen at the top of a tab (Today,
Library, Settings) has no Back; its title shares the row with its actions. `BackLink` is a chevron and
the name of the place it returns to, never the bare word Back. In the hierarchy, Back names the parent
(`CollectionBack`). From a list (search, Recent, a tag, a check), Back returns to that list by history,
keeping its position, and `CollectionLocation` puts the Deck path under the title as one quiet line of
tappable names that wraps rather than scrolling sideways. A path is never shown beside Back or above
the title, and the same place is never named twice.

**Container** (`ui/card.tsx`). `Card`, `Panel` (a well), `RowGroup` (rows sharing one card, separators
starting at the text), `GroupLabel`.

**Floating** (`ui/dialog.tsx`, `ui/toast.tsx`, `ui/sheen.tsx`, and the tab bar in `app/shell.tsx`).
Maximum two floating layers on screen. A dialog is a centred panel, at every width, and everything it
holds fits without scrolling. A toast is one line with no action and leaves by itself.

**Status** (`ui/chip.tsx`, `ui/progress.tsx`, `ui/spinner.tsx`, `ui/states.tsx`). Four chip tones and
no others: due, new, slipping, scheduled. The spinner appears only inside a control that was pressed; a
screen gets a skeleton.

---

## Glass

One implementation, four ingredients: a translucent tint, a backdrop blur, a hairline border, and light
gathering at the edge. Glass says one thing, that this surface is above the content.

**Cards and rows can carry glass under the default `all` scope.** The `floating` scope keeps these
surfaces opaque. Fields retain their input surfaces.

**Never stack two blurred layers.** A glass element inside glass drops its blur and takes an opaque
nested tint. The rule is enforced in `global.css`, not left to discipline.

**Never animate the blur radius.** Layers arrive by transform and opacity with the radius already
fixed. `src/styles/motion.test.ts` and a Playwright test both check it.

### The three levels

| Level    | Blur | Tint, by layer  | Saturation | Where                                       |
| -------- | ---- | --------------- | ---------- | ------------------------------------------- |
| `full`   | 34px | .78 / .58 / .54 | 1.9        | The default, and what the mockup recommends |
| `subtle` | 14px | .90 / .72 / .66 | 1.4        | Phones that stutter                         |
| `off`    | none | opaque          | none       | The same surfaces without the blur          |

Three tints, because the three kinds of layer carry different text and the floor is always the quietest
text on the layer.

- `--g-alpha` is a toast, and a card or a row once the effect reaches them. They carry secondary text,
  which needs .78 over the worst backdrop.
- `--g-alpha-bar` is the floating bars. Every label on a bar is primary, so the floor is primary and the
  tint can be .58.
- `--g-alpha-sheer` is a dialog, which sits over a scrim that has already dimmed the backdrop and can
  therefore be sheerer still. A dialog blurs without the saturation boost the bars use: with it, the
  primary button under a dialog showed through the dialog's rows as a blue glow.

Off is not a failure state: it is what a browser without `backdrop-filter` already gets, and what the
declared fallback background paints first in every case.

**Transparency and contrast are one dial, not two.** The share of the backdrop that shows through a
tint is exactly one minus its alpha, so "more see through" and "less contrast" are the same request.
There is no third option: `backdrop-filter: brightness()` lowers the worst case and the visible
variation by the same factor and buys nothing.

What buys something is taking the quiet text off the layer. A bar's current tab is marked by the pill
travelling under it, not by the tone of the words, so every label on a bar can be primary, and that
moves the floor from secondary to primary. Measured over the worst backdrop a bar can have, which is
the theme's own primary text scrolling underneath it:

| On a bar at .58 | Dark         | Light        |
| --------------- | ------------ | ------------ |
| Primary         | **4.55**     | **6.46**     |
| Secondary       | 2.31, banned | 2.74, banned |

Both quieter tones are redefined to the primary one on a bar in `global.css`, the same way tertiary is
redefined to secondary on every other glass layer, so a label that moves onto a bar is corrected rather
than left to fail quietly. `src/styles/contrast.test.ts` reads the alphas out of the token file and
prints every ratio on each run.

### Where it applies

A second setting, and the reason the first rule exists.

| Scope      | What carries the effect                                                 |
| ---------- | ----------------------------------------------------------------------- |
| `floating` | Bars, the tab bar, sheets, toasts. The default                          |
| `all`      | Those, plus eligible cards and rows; collection hierarchies stay opaque |

The device starts at Full with Panels and cards. An explicit choice of either scope takes precedence
from the first paint. Collection hierarchies use a shared backdrop and keep distinct surfaces for
folders and decks. `tests/performance.spec.ts` measures both scopes.

With the effect off the scope has nothing to act on, so the group dims to 40% and its cells report
`aria-disabled` rather than disappearing. A control that vanishes teaches nobody why it went.

### The setting, and the ceiling

Settings › Appearance carries the choice, and it is a device preference: applied before React exists,
written synchronously, and never synced to the account. A phone and a laptop have different reasons for
their answer.

The level painted is the chosen one capped by what the device can afford. Three signals lower the
ceiling on their own, and when one does, the panel says so in plain words rather than quietly
disagreeing with the control:

- the system asks for reduced motion,
- the device reports four gigabytes of memory or less,
- a measured frame rate during a scroll falls below 55.

The first two are read before the first paint, in `index.html` and again in `preferences/glass.ts`. The
third arrives while the app is running, from `preferences/frame-rate.ts`, and steps the ceiling down one
level at a time. It needs two bad windows, not one, and it is session scoped: the next load measures
again.

### The budget

The product budget is 55 frames a second. Focused note-list checks protect normal virtualization
behavior; the separate visible `Performance benchmark` workflow measures the
5,000-note scenario in a 375 by 812 viewport at two device pixels per css pixel with the processor
throttled to a quarter speed through the debugger. That benchmark reports the same 55 fps threshold
but is informational because hosted Windows runner variance is not a product failure.

Measured in the 2026-10-09 built-app refinement pass, at 4× CPU slowdown:

| Scope            | Frames a second | Worst frame | Blurred rows |
| ---------------- | --------------- | ----------- | ------------ |
| Panels only      | **60.0**        | 16.8 ms     | 0            |
| Panels and cards | **60.0**        | 16.8 ms     | 0            |

The pre-refinement 500-Deck baseline measured 58.7 fps in both scopes. The 5,000-Note scenario retained
60.0 fps, with a bounded 14 mounted rows after the change versus 12 before. The compact entry leaves
more content visible. These local observations preserve the existing 55 fps budget; small differences
near the 60 Hz display cap are not evidence of a general production speedup.

---

## Motion rules

Entrances and exits animate transform and opacity. Inline disclosures and the bounded typing layout
also interpolate their height. A keyboard resize that would cover an action caps the layout
immediately. Keep backdrop blur stationary during these layout changes.
The bounded 160px Practice completion ring is the sole paint exception: its SVG stroke-dashoffset
and numeric percentage advance together over `--dur-completion` (720 ms, the one duration outside
the four), on `--ease-inout`, after the panel's own `--dur-2` entrance, without delaying controls.
At 340 ms the count ran mostly under the entrance fade and jumped several percent a frame, which
read as cheap. Its accessible percentage is final immediately; reduced motion displays the final
result.

**Every entrance fills `backwards`, never `both`.** `both` holds the last keyframe on the element for
as long as it lives, and a held transform, even `none`, keeps that element on a composited layer of its
own for ever. The screen stagger did exactly that to the container holding five hundred rows, and the
library scroll fell from 60 frames a second to 8.7 with nothing on screen looking any different. Exits
fill `forwards`, because something on its way out has to stay where it ended until it is unmounted.
`src/styles/motion.test.ts` fails the build on `both`.

- Screens arrive in the direction the person moved. Deeper in the hierarchy (Library to a Deck to a
  Note) the screen comes in 14px from the right; Back brings it in from the left; a tab change, a
  sideways step between siblings, rises 6px. `--dur-3` on the arrival curve, `--dur-2` for a tab.
  Entrance only: a cached screen is readable at once and never waits for the old one to leave. The
  shell sets `data-arrival` once per screen from the history index; nothing inside the screen animates
  for it. A Library folder is a query parameter, not a screen, and keeps its mounted tree.
- Inside a Study or Practice sitting the next card's reading area comes in 20px from the right and
  Undo brings the previous one back from the left; the card surface stays put, so a sitting reads as
  one card being turned. The frame stays anchored while the typing layout fits into the viewport
  left by the keyboard. The field moves into a safe position before focus.
- Dialogs grow from 8px below at scale 0.96 and leave towards 6px below at scale 0.98. Panel and scrim
  use `--dur-3` in both directions. The portal band stays mounted through the exit. The panel takes
  focus on entry so a text field does not open the keyboard during the entrance.
- The app background stays stationary at every width. The scrim, glass surface and shadow provide
  depth without transforming the root or changing the containing block of fixed navigation.
- Menus open out of their trigger: a 4px approach and scale 0.96 from Radix's collision-aware origin,
  `--dur-2` to open, the same endpoints reversed over `--dur-1` to close, without overshoot.
- Toasts rise 12px at scale 0.96 over `--dur-3` and leave 8px down over `--dur-2`. They stay for their
  reading time: 1.5s plus 65ms a character, between 3.5 and 7 seconds, failures between 5 and 10,
  paused while hovered or focused. On phones they sit 8px above the tab bar, with safe area counted
  once; with the keyboard open they sit 8px above it. Desktop feedback uses the bottom safe area plus
  16px.
- Every inline disclosure is `ui/disclosure.tsx`; native `<details>` is not used. The body grows on
  `grid-template-rows` from `0fr` to `1fr` over `--dur-3`, and its content fades in a `--dur-1` beat
  behind the growth and leaves faster than the space closes. A change to the contents of an open body
  can animate its size. Toggling the disclosure cancels that animation so the grid owns the motion.
- The learning card keeps a stable reading surface. Before reveal its prompt is vertically centered.
  Reveal moves the prompt upward using a measured transform over `--dur-learning`, draws a divider with
  scaleX/opacity, and introduces the answer below it. Prompts and answers step down in size past 40
  and past 100 characters, so a sentence fits the card instead of scrolling inside it.
- Grabbing a Library grip lifts the Folder or Deck at its existing size and position with a floating
  shadow. The source stays at 40% opacity. Nearby rows settle into place on release.
- The focus ring is instant. The halo behind it fades over `--dur-1`.
- What hangs under an open deck arrives with the reveal. The disclosure has already turned by then, so
  the movement is the answer to it.
- Something appearing in place rather than from somewhere pops: a chip, a strength bar, `--dur-2` on
  the entrance curve, from 0.99.
- A press answers everywhere, and by less the larger the thing is: a control gives 0.985, a card or a
  row 0.99. Controls release over `--dur-2` without overshoot; text actions dim to 0.7.
  Tab and segmented transitions retain their existing motion. A large thing moving as far as a small one reads as loose.
- The segmented thumb and the tab pill travel over `--dur-3` on the spring, and give a little when the
  group is pressed. At `--dur-1` a thumb has not travelled as far as the eye is concerned, it has
  teleported; the platform's own controls take about this long, and the spring is what makes the
  arrival read as a settle rather than a stop.
- The tab bar leaves downward when the keyboard arrives, and comes back the same way.
- A switch moves as one thing: track colour and knob both take `--dur-3`, the knob on the spring.
  Turning Animations off lets that switch finish before every duration collapses.
- A checkbox moves exactly as a switch does, because it is drawn as one.
- A Library Folder opens and closes as a disclosure does (`Fold` in `ui/disclosure.tsx`): its children
  grow into place and the rows below slide; closed, the children unmount.
- On a touch screen a pressed button also gives 0.97 under the finger as it dims to 0.7; rows dim.
  The press is the attribute `src/lib/interactions.ts` sets and a scroll clears, so a scroll that
  starts on a control never makes it flinch.
- Errors shake once, 320ms, 4px. That is the only expressive motion in the system.
- No loops except the spinner and the skeleton sheen, and both stop when content arrives.
- `prefers-reduced-motion` collapses every duration to 1ms. States still change, nothing travels. The
  switch in Appearance does the same thing by hand.

Checked three ways: `src/styles/motion.test.ts` reads every keyframe in the stylesheet, including ones
no screen uses yet; `tests/motion.spec.ts` reads computed durations out of a real browser with the media
feature emulated and with the switch set; and the screenshot tests run with animations disabled so a
movement cannot hide a layout change.

---

## The keyboard, and where the bottom of the screen is

The two hardest things about a phone browser, and the two the interface was worst at.

The shell's top padding includes `--safe-top` at every breakpoint. A stationary canvas-colored
cover occupies that inset above scrolling content, so headings cannot paint into the installed
phone's status area. It has no pointer interaction or viewport subscription.

**A `position: fixed` element is placed against the layout viewport**, and the bottom navigation relies
on that native Safari positioning. It does not receive a second browser-chrome translation. The viewport
tracker detects keyboard coverage at normal scale while an editable field is focused. It follows
the remaining occlusion while Safari pans and briefly retains the geometry after blur while the
keyboard retracts. Ordinary document forms use native focus scrolling. A dialog can reveal a field
by scrolling its own body.

| Variable                   | Is                                                  | Used by                                    |
| -------------------------- | --------------------------------------------------- | ------------------------------------------ |
| `--keyboard-inset`         | The remaining covered bottom area with a keyboard   | Dialog and keyboard-aware layout           |
| `--keyboard-accessory`     | Extra clearance for the iOS floating input toolbar  | Dialogs, toasts, authentication and typing |
| `--chrome-inset`           | Always effectively zero for native fixed navigation | Compatibility variable                     |
| `--visual-viewport-height` | How tall the part on screen actually is             | The band a dialog is centred in            |
| `--visual-viewport-top`    | Where the part on screen starts                     | The top edge of that band                  |
| `data-keyboard` on `html`  | `open` or `closed`                                  | Anything that hides or tightens for a key  |

Signed-out forms share a branded frame centred within the small viewport. When the keyboard opens,
the document gains scroll room below it without recentering the form under the focused field.
Sign-in hands focus to the two-factor heading. The code input opens the keypad when activated.

The tab bar's own offset is `max(safe-area-inset-bottom - 12px, 8px)`, not the safe area plus a gap. A
phone's home indicator occupies 34 pixels and a floating bar is meant to sit close to it, the way the
platform's own do; a gap on top of that left the bar hovering 54 pixels up, which reads as a bar that
has come loose.

**A dialog is centred in the part of the page a person can see.** `[data-dialog-band]` is a full width
band as tall as `--visual-viewport-height`, and the dialog is centred inside it, so when the keyboard
takes the bottom 336 pixels the band becomes 476 tall and the dialog moves up with it. The band carries
the `z-index`, not the dialog: a fixed element creates a stacking context of its own, so a number on
the dialog inside counts for nothing against the scrim outside it.

The band centres its dialog with `margin: auto` and scrolls, and neither is
decoration. Flex alignment centres by overflowing equally in both directions, so a dialog taller than
the band loses its top edge off the top of the screen with no way to scroll back to it, and one
Android browser reports a visible height smaller than the truth while its keyboard animates. An
automatic margin centres what fits and resolves to zero when nothing does; the scroll is what makes a
dialog reachable even when the measurement is wrong. `tests/keyboard.spec.ts` sets the band to 200
pixels and checks the top edge is still on screen.

A dialog used to be a sheet against the bottom edge on a phone. That is the wrong shape for anything
with more than a field in it. A sheet grows upward from the bottom, so its heading is at the top of a
tall box and its content is at the foot of the screen; setting up the second factor put the QR code,
the setup key, the field for the code and the button in that order below the fold, and every one of
them needs the keyboard. Centred, the same content is measured against the middle of the screen and
both edges give way at once.

**Fixed-form dialogs fit without scrolling, at 375 by 812, in the active English presentation.** That is a rule
and it is measured: `tests/dialogs.spec.ts` opens every dialog in the app and fails if the scrolling
part holds more than it can show. Variable-length Deck and field pickers are the exception: only their list scrolls, with heading and Apply fixed. A fixed form that does not fit is a screen that wants splitting into
steps, and setting up the second factor is now four of them rather than three.

**A dialog is still three parts, not one scrolling block.** A heading that stays, a body that scrolls
if it has to, and a footer that stays. Compose one with `DialogBody`, `DialogFooter` and, when there is
a form involved, `DIALOG_FORM` on the form itself so the form is the column rather than the dialog.
Anything that has to be answered before the action goes in the footer with it: the box confirming the
recovery codes have been saved is there, because at the foot of a scrolling column it was below the
fold while the button it unlocks was above it.

Signed-out forms share a card with a stable top margin on phones. Native focus scrolling reveals
fields, with space reserved below the card for the keyboard. On larger pointer-driven screens, the
card centres vertically when it fits. Registration recovery codes enter as a new screen in the same
frame, and focus moves to its heading. In two-factor setup, the QR and manual-key views share one
body area so changing methods keeps the title and actions in place.

**The tab bar leaves.** It belongs to the bottom of the screen and the keyboard has taken that. Native
fixed positioning handles Safari's browser chrome without an additional lift. Blur, resize, pageshow,
and visibility changes remeasure so stale geometry cannot leave navigation hidden.

These are checked in `tests/keyboard.spec.ts`, which stages a 336 pixel keyboard by setting the variables
the tracker sets and then measures where things actually are.

---

## Composition rules

- One gutter: 20 on a phone, and content never touches it.
- A screen is a title block, content, and one floating layer. Titles are one line; a title that needs
  two is the wrong title.
- One primary action per screen. Everything else is quiet or text.
- Depth ladder in order: canvas, card, raised, floating. Never skip a rung, never nest a card in a card.
- Vertical rhythm from the scale only: 8 inside a group, 20 between groups, 24 between blocks.
- A dialog is for a decision belonging to the screen behind it. Anything with its own title and its own
  back is a screen.
- A dialog fits a phone whole. If it does not, it is more than one step.
- No screen is mostly empty. If content is thin, the screen carries the next action and the reason for
  it. None of the three states is a centred icon in a void.
- Numbers are mono and tabular. Counts and dates never shift the layout as they change.
- Repeated identical operations are one group with a count, not one row each. If the action on every
  row does the same thing, it is one action on the group. Draw a row of its own only for an item that
  needs a decision the others do not, and say in the group how many are simply waiting. A queue that
  drains should change its numbers, not its height.
- Frequent actions live in the bottom third. Minimum touch target 44. Safe area insets are respected,
  and so is the on-screen keyboard.
- Secondary tools for one object go in that object's menu, not in a column of text buttons under its
  title. A Deck's study skills, its checks, pausing and restarting are the Deck options menu.
- The Library screen holds the hierarchy and three ways in: one search field-shaped button (Notes or
  Folders & Decks, switched on the search screen), Recent, Tags & Sources, and Checks. Checks lists
  Possible duplicates, Content checks and Slipping cards with one line each on what they look for.
  Folder screens show the hierarchy only.
- A scope choice shows its label beside it ("Look in"), so a Deck name in a select never reads as a
  heading. Filters beyond search and scope fold behind a Filters button that marks when one is set.
- A status line about where results came from appears only when it changes what the person should
  trust: offline results say so; server results say nothing.

---

## Accessibility

Every ratio is computed from the token values by `src/styles/contrast.test.ts`, which prints all forty
on every run. AA is the floor, not the target.

| Surface                          | Primary | Secondary | Tertiary      | Accent |
| -------------------------------- | ------- | --------- | ------------- | ------ |
| Dark, canvas                     | 16.52   | 8.38      | 6.09          | 8.36   |
| Dark, card                       | 14.92   | 7.57      | 5.50          | 7.56   |
| Dark, bar glass, worst backdrop  | 9.06    | 4.60      | 3.34 · banned | 4.59   |
| Dark, sheet over the scrim       | 9.88    | 5.02      | banned        | —      |
| Light, canvas                    | 16.18   | 6.85      | 4.52          | 7.22   |
| Light, card                      | 16.91   | 7.16      | 4.73          | 7.54   |
| Light, bar glass, worst backdrop | 11.15   | 4.72      | 3.12 · banned | 4.98   |
| Light, sheet over the scrim      | 10.68   | 4.52      | banned        | —      |

White on the accent fill measures 6.68 in dark and 7.54 in light, so a filled control never changes its
label colour. Error text measures 6.89 on a dark card and 6.64 on a light one, and an error is always
marked by border and wording too, never by colour alone. The focus ring measures at least 7.12 against
every surface it can land on, well over the 3 it needs.

The glass rows use the worst backdrop that can really occur: the layer sitting directly over a
primary-text glyph. **Tertiary text is banned on glass in both themes**, and the ban is enforced rather
than documented: a blurred layer redefines `--text-tertiary` to the secondary tone, so a caption that
moves onto glass is corrected instead of failing quietly.

Disabled text sits below AA by design. A disabled control is not content, and its label is always
repeated in an adjacent hint that does pass.

---

## The words

Phase 7 presents English only. Stored locale preferences and the translation infrastructure remain
compatible; the bilingual glossary below is retained for future localization. Existing Russian copy
uses ты everywhere; the app belongs to one person.

### Glossary, and the only permitted pairs

| Concept           | English                        | Русский                            | Never                                 |
| ----------------- | ------------------------------ | ---------------------------------- | ------------------------------------- |
| folder            | folder                         | папка                              | колода                                |
| deck              | deck                           | набор                              | колода                                |
| note              | note                           | запись                             | заметка, факт                         |
| card              | card                           | карточка                           | —                                     |
| review            | review, to review              | повтор, повторить                  | ревью, тренировка                     |
| due               | to review, today               | на повтор, сегодня                 | просрочено, к сдаче                   |
| new               | new                            | новое                              | невыученное                           |
| stability         | holds for about 2 months       | держится ≈2 месяца                 | стабильность                          |
| difficulty        | hard for you                   | трудное для тебя                   | сложность, difficulty                 |
| target retention  | how often you want to remember | как часто хочешь вспоминать        | удерживаемость, ретеншн               |
| lapse             | forgot 3 times                 | забыл 3 раза                       | срыв, ошибка, провал                  |
| leech             | slipping                       | ускользает                         | пиявка, проблемное                    |
| session           | session                        | подход                             | сессия, сеанс                         |
| streak            | 6 days in a row                | 6 дней подряд                      | серия, стрик                          |
| daily time budget | minutes a day                  | минут в день                       | лимит, бюджет времени                 |
| wave              | wave, 8 new words let in       | волна, впустили 8 новых слов       | батч, партия                          |
| triage            | triage                         | разбор                             | сортировка, триаж                     |
| unsure (triage)   | Unsure                         | Сомневаюсь                         | не уверен, неизвестно                 |
| two-factor auth   | 2FA                            | двухфакторная аутентификация (2FA) | вход в два шага, двухэтапная проверка |
| recovery code     | recovery code                  | резервный код                      | код доступа, код восстановления       |
| direction         | ask both ways                  | спрашивать с двух сторон           | направление, реверс                   |
| target language   | language being learned         | изучаемый язык                     | целевой язык, target language         |
| native language   | translation language           | язык перевода                      | родной язык, язык объяснений          |

Folders organize folders and decks; decks are leaf study sets containing notes. Folder defaults
apply to descendant decks without making the folder a study set. Folder body activation navigates;
only a separate chevron expands a tree. Deck activation opens notes directly, with no chevron.
At root and in each folder, offer both New folder and New deck. New deck asks for a name and both
languages, each starting on a disabled Choose a language entry or on the folder's language, and
Create waits for all three. A Deck without both languages says so in one quiet line on its screen,
with Set languages under it; nothing else on the screen waits for it.

Tree depth belongs to indentation and connectors, never to the object name. Flat pickers use the clean
name on the first line and a muted ancestor path on the second line. A note swipe reveals a trash
action; a separate activation performs recoverable deletion. Every row also has a keyboard-accessible
menu. Permanent deletion is available only in Deleted, with exact identity, server counts, an
irreversibility statement and a required acknowledgement checkbox.

Import modes have a selected surface, inset outline, stronger text and a checkmark, plus pressed
semantics. Examples require confirmation before replacing non-empty input. Distinct import rules use
separate semantic list items, not a dense paragraph.

### Copy rules

- Write each language natively. A word-for-word calque is a bug, and so is inventing a folksy
  replacement for a term people already know. 2FA is the name in the active English presentation.
- A button names its action. Use a short verb when the immediate context identifies the target, such
  as Delete / Удалить. Add the object only when it prevents ambiguity.
- An error says what happened, then what to do. No apology, no exclamation mark. Two sentences at most,
  and the second one is always doable.
- Outcome, not mechanism. The algorithm is our problem; the person needs to know what it costs them, in
  time and words kept.
- Shorter than you think. A label is shorter than a sentence, and most places need neither.
- A screen does not open with a paragraph explaining itself. If the controls need one, the controls
  are wrong. Explanations belong where a decision is made (a dialog, an empty state, a drill-in), and
  stay one or two sentences.
- Language selection is hidden during the English-only presentation gate.

The full string list, with what is wrong with each, is in `docs/copy-audit.md`, regenerated by
`pnpm copy-audit`.

---

## Adding a screen

1. Write concise English from the glossary. If a term is missing, add it to the glossary
   before writing the screen.
2. Name the one primary action. If there are two, it is two screens.
3. Compose from the inventory. A new component needs a written reason and all seven states.
4. Use semantic tokens only. If you need a value with no semantic name, add the semantic name. Never
   reach into the raw layer from a component.
5. Draw loading, empty and error at the same time as the default. A screen without its three states is
   not finished.
6. Check both themes and glass off. Anything that only works in one of them is not built yet.
7. Measure any new colour pairing and write the ratio next to it. AA is the floor.
8. Add it to the gallery at `/dev/components`, and add a screenshot test.
9. If it has a field, open it with the keyboard up and check the action is still reachable. A dialog
   uses `DialogBody` and `DialogFooter`; a full page form reserves `--keyboard-inset` underneath.
10. If it is a dialog, check it fits 375 by 812 whole, in the active English presentation, with nothing below the fold.
11. Scroll it on a phone. Below 55 frames a second the screen changes, not the phone.
12. Draw the change in the mockup as well. `Design systems/neuron-visual-system new.html` is the
    reference the system is judged against, and a change that is only in the code makes it wrong.

---

## Running the checks

```
pnpm typecheck
pnpm lint
pnpm test
```

`pnpm lint` includes the token check. `pnpm test` includes the contrast measurements and the motion
source check. These checks and the API/database safety gates remain independent of browser selection.

```
pnpm --filter @neuron/web test:screens --project=phone-interaction --project=desktop-interaction
```

Locally Playwright starts the dev server. In CI it tests the built app through Vite preview. The
required `Browser and screenshot tests` check retains its branch-protection identity and runs on Linux:
`smoke.spec.ts` always checks Today to Study, Library to a deck, and Settings to an account action.
For a screen change, `scripts/select-browser-tests.mjs` adds that surface's existing interaction specs.
Shared browser infrastructure runs the complete phone and desktop interaction suite. CI workflow
dispatch also runs the complete interaction suite. The separate `Full browser regression` workflow
runs interaction and visual suites every Wednesday and on manual dispatch. Interaction workers may run
concurrently; CPU-sensitive benchmarks and Windows snapshots use one worker.
Run Windows visual contracts locally with
`pnpm --filter @neuron/web test:screens --project=phone --project=desktop --workers=1`.

Baselines carry the platform in their name, because the interface face is the platform's own: the same
page is set in SF Pro on a Mac and Segoe UI on Windows, and neither is wrong. The committed baselines
are `win32`. The `Windows visual contracts` job runs on PRs that change shared visual primitives,
styles, theme, config tokens, the screenshot specs, or their baselines. It is separate from the required
interaction check and still runs when that check fails after selection. Review the rendered diff and
intended design before updating a baseline. A baseline
is updated deliberately with `test:screens:update`; an old image does not define product behavior.
Geometry and timing assertions deserve the same contract review. Fix the implementation when it breaks
the intended behavior; fix the test when it encodes obsolete behavior. A mocked card or session proves
the tested renderer and interaction, not that a user can enable that mode. A test claiming a full user
journey must use a state the product can create and exercise the relevant controls.

The `Performance benchmark` workflow runs manually via `workflow_dispatch` only; it is informational
and is not a required release check. Automatic main-push and weekly triggers are disabled. Its hosted
5,000-note and 500-row results report measured FPS and the 55 fps comparison in the job summary and
emit a warning on a miss; an infrastructure or structural test failure still fails the workflow. To enforce the threshold in a
controlled performance task, set `PERFORMANCE_BENCHMARK=true` and
`PERFORMANCE_ENFORCE_THRESHOLD=true` for the phone-performance project.

## Learning composition

Today gives the real ready count the strongest typographic emphasis. Estimated time and review/new
counts are secondary. Study is the single filled primary action. Deck scope, session time, and Study
mode remain visible beside that action, with populated defaults and no required setup step.
Scope selection lives in a dialog with clean Deck names and quiet ancestor paths. Paused is metadata,
not another dashboard tile. No decks selected and caught up are distinct states. Caught up keeps next
review and the Deck Practice entry compact.

Study and Practice use `LearningCard`: a generous reading surface, quiet truthful context, large prompt,
and a separated revealed answer. Compact session controls and a thin semantic Progress line precede
it; reveal/grade actions stay in a predictable lower region. Practice counters measure currently learning
and known Notes; unseen Notes contribute to neither. The active Practice progress line measures Known
Notes over all eligible Notes in the current run, across rounds and resumed visits. Undo and live
membership reconciliation update the same ratio. The Deck entry retains its separate classified-progress
summary; completion retains its Known ring. The compact label/count row retains identical anchors during Typing. They do not
imply SRS mastery. Never invent
language pairs, grammar, streaks, or statistics not provided by the current model/presentation recipe.

Triage reuses the same composition. The Note's word is the prompt, its meaning waits behind Show
meaning, and Open Note sits beside it. Known, Unsure and New are three equal stacked quiet actions in
the action band with their running counts, shaped like the Study grades. None is filled: no decision is
the expected one. Undo and the decisions list are header icons. The list is a Note-list screen of dense
rows with the decision as quiet trailing text. The Deck entry is a quiet card for a Deck of 20 or more
Notes. It fetches nothing, so it never arrives late or moves with connectivity; it shows progress once
a sweep has been opened in the visit.

The learning wave is a quiet card beside the triage entry on a Deck larger than one wave: the wave as
the heading, started out of size as the 12 px count with the shared progress line, then four short
lines in reading order. What waits in this wave, Unsure first. What Study lets in today, the only line
in primary text, or the plain reason none comes in. When the next wave starts. How much waits after it,
and that it costs no time until it starts. It has no action: triage, Mark as known and the one-off
"Include more new material" in Study setup are the controls. Like the triage entry it requests nothing:
it shows the waves of the last plan Today made in this visit, so it never arrives late, moves with
connectivity or costs a plan. Before Today has planned there is no card, and neither is there for a Deck
no larger than one wave or with every Note started. Today's Deck rows name the
wave, `wave 3: 32 new`, instead of every new Note a large Deck will ever hold.

Standalone meaningful actions such as Practice and Undo have a bounded neutral control. Lightweight
utilities such as the Practice entry settings may use text treatment when the surrounding group makes
their role clear. Avoid multiple equal-weight action slabs competing with Study.

Library drag lifts the full collection row. The source retains its footprint at reduced opacity, sibling
placement uses a thin rounded accent band, and valid folder containment uses a quiet tint. Invalid
placements have no accent or explanatory target labels. The handle remains a generous touch target
with a small grip; menu-based movement remains available.

Empty collection copy is rendered only after the relevant request settles successfully. A pending or
refetching empty cache shows a loading state; errors provide Retry. An import prefetches its destination
before offering completion navigation. These states must never claim absence based on an unresolved
request.

Grammar is progressive disclosure, not a permanent form wall. New vocab Notes start collapsed;
stored grammar opens by default with a quiet Has details cue. Applicability follows target language
and part of speech; stored/edited values remain discoverable after context changes. Collapsing never
changes data and editing never closes the section. Practice field combinations use human labels and
populated values, never raw paths.

Meaningful local containers open on the press: menus, Grammar, field/scope pickers and
confirmation dialogs do not wait for network work. Preserve known content during reconciliation and
load only unresolved content in place. Learning-card contents and answer/grade regions use the short
`neu-reveal` motion; the session frame stays anchored while a typed reveal expands its reading surface.
Existing press, switch, dialog and progress motion
remain authoritative. Pointer-following drag/swipe has no easing behind the finger. Reduced motion
collapses animation through the existing global preference contract.

### Acceptance patterns

`ModeHeader` uses equal side columns with a centered title, a quiet 44px exit target and optional
secondary action. Study uses an accessible Undo icon. Thin progress sits directly below the header.
Active Practice uses the same Undo icon; recipe/settings belong to the entry/resume surface. Undo
traverses this active visit, including completion, and restores the current card and classified counts.
Practice completion uses a restrained percentage ring and known/remaining counts, with explicit
continue, finish and restart actions. A Deck's Practice entry puts Start or Resume beside its quiet
setup action. A saved run adds the classified count and a progress line. Practice setup also belongs
in the Current practice card header. Active Practice uses aligned
numeric counters with accessible Still learning/Known labels; normal persistence has no visible Saved
label. Only saving errors require attention. Completed runs remain completed until explicit restart.

Practice uses Space to reveal, 1 for Still learning, 2 for Known and U for visit-local Undo.
Desktop context and control titles expose the shortcuts. Native controls, editing, IME composition,
modifiers, held keys and open dialogs retain their own keyboard behavior. Reading focus follows the
question, revealed answer and completion summary without opening an answer keyboard; progress is a
question description rather than a second live announcement. Field-picker cancellation returns to its
opener. A local save temporarily disables response actions; delivery acknowledgement preserves an
identical pending intent without overriding a changed run.

Practice setup keeps all response modes discoverable. Invalid fields or an empty eligible pool have a
concise contextual reason beside Start. Typing offers an explicit eligible single-field answer choice;
Listening offers Word selection and Deck-language recovery. Missing system audio retains Show answer
fallback. These are local recipe edits until Start and, for a changed saved recipe, explicit replacement
confirmation. They do not depend on Deck Study-skill activation or change the durable run implicitly.

Grammar has its own bordered secondary surface, compact disclosure and inline Deck-language setup.
The shared reveal is a short fade with 6px vertical settling. Pointer manipulation has no interpolation.
Delete buttons and a committed swipe fade the live Note row in place before its slot closes. A Note
stays hidden during the write even when a browse response arrives with older data. Partial gestures
preserve row geometry. Note deletion confirmations let touches through and expire on their own timer.

Note participation appears as a Studying/Known badge in a bordered section. Card readiness is separate
card availability, not a persisted Note status. Mark as known preserves schedules; Return to study
reactivates them. Restart learning is a separate disclosed reset action that preserves Review history. Status transitions use the existing
short reveal animation and never wait for animation completion before publishing local state.

### Focused typing composition

Active Study and Practice own their exit and bottom actions; global navigation is hidden until exit.
`LearningCard` reserves a stable reading area with internal overflow. The prompt and target answer use
`--type-learning-prompt` and `--type-learning-answer` (36–56px, platform UI font, primary contrast).
Reveal moves the same prompt upward over 340ms while the divider draws and the answer enters.
Submission captures the displayed prompt and surface before blur, then commits feedback, reveal
and the end of keyboard-ready composition together. The final reading layout settles once; a separate
visual surface expands with scaleY and a bounded clipping mask while the prompt follows its measured
transform. This avoids height animation and repeated reading-layout work. Panels and cards glass uses
the stationary shell backdrop, with its existing tint, rim and device effect limits. Native keyboard-close
samples do not recompose the revealed layout. There is no idle frame polling or retargeting on unrelated
renders. Interrupted encounters cancel their animations; reduced motion goes directly to the final composition. Advancement and Undo never retain another encounter's content.

The response field belongs inside this learning surface. Active Study and Practice stay fixed to the
layout viewport and do not subscribe to visual-viewport measurements. Before native focus, tapping the
typed-response activator synchronously establishes a keyboard-ready composition and places the input
above the expected keyboard band on phone widths. Desktop keeps the normal reading height. Focus remains
inside that same activation gesture. Safari's keyboard
then enters below the anchored surface without a second learning-frame geometry commit. The card consumes
the remaining visible band after header, response, actions, and safe areas; the prompt and action remain
reachable. Persistent header and progress controls keep their anchors through focus. Input
stays at least 16px. Return, explicit newline insertion and Check share one local submission path;
submitted text is captured before blur, and ordinary blur retains the draft visibly in the activator.
The input remains mounted through keyboard dismissal so a late native submit can still reach its form.
Empty or composing Return does not check. Feedback and ratings remain available without
transport. Long reading content scrolls within the card; grading remains outside it. Unusually small
viewports and enlarged text are checked in browser coverage and remain part of physical-device acceptance.

Spelling alignment preserves submitted casing and text. Correct characters use `--text-correct`;
errors use the error tone and an underline, with a dotted insertion for omitted characters. The target
answer remains prominent above this comparison. A single short result and screen-reader descriptions
replace a permanent legend. Accepted alternatives receive the same accepted treatment as the canonical
answer. Feedback never chooses an FSRS rating.

Listening reuses this Typing composition. The hidden term is spoken on request and checked against the
term plus accepted answers. Back/meaning/context appears after checking; Show answer stays a secondary
escape. Listening setup explains missing language/voices and opens individual Deck settings directly.
The normal picker shows a small recommended compatible set and preserves the explicit device-local
selection. Other ordinary voices live behind More voices. Identified Apple effects are excluded;
Albert is available only by deliberate selection. No browser quality tiers are presented.

Today keeps Ready, review/new counts, estimate and Study prominent for the selected language/sitting.
When multiple distinct effective target languages participate, the selected language appears quietly
beside Study setup with a small accent indicator. The shared aggregate Ready count lives inside the
expanded setup, alongside language and scope choices, rather than competing with the main metrics.
One effective language has neither a selector nor an aggregate language count. Study setup collapses
to a sliders icon, label, optional language context and disclosure; expanded controls retain
their temporary choices when closed. Deck selection has one value row and a hierarchical picker:
Folders select descendant leaf Decks, language filtering preserves ancestry, and normal Daily Study
participation remains distinct from temporary selection. Card display controls populated supporting
content with a dominant answer and quiet labels/groups; scheduled skills retain their meanings.
Valid setup defaults closed. Unavailable modes or Listening configuration requiring intervention expose
the controls automatically. Persistent Deck skills remain separate, deliberate settings.

Audio has a 44px target and 24px glyph on visible target-language content. A missing voice in Listening
shows its fallback immediately; a normal word's audio action explains unavailability on tap. Playback
never exposes a hidden target outside Listening and never blocks Reveal. Completion draws clockwise and
counts over `--dur-completion` without gating controls; reduced motion starts at the final value. An interrupted
counter continues from its displayed value rather than restarting at zero.

Library Folders retain substantial, subtly outlined 18px surfaces and a 96px minimum row height. Leaf Decks
use compact 72px rows with 12px corners and regular titles. Folders use a filled icon shell and semibold
title; their disclosure chevron sits to the left of the icon. The title opens the collection; every row retains its
drag grip and action menu. Titles and concise Deck/Note counts wrap naturally. Due/new Card detail is
available in the action menu, rather than repeated on every row.

Under Panels and cards glass, Decks use translucent floating tint and a glass rim over one stationary
blurred canvas plane shared by the Library. Folders share that plane with a denser translucent tint
and a restrained upper structural edge, preserving their filled icon shell and semibold hierarchy.
The plane covers the content column, including the gaps between rows. Individual rows share its blur.
Ten visible independent filters measured 31.3 fps at 4× CPU slowdown. The shared plane measured
59.0 fps for 500 Decks against a 55 fps budget. Panels only
and glass-off retain opaque collection surfaces. Device effect limits still control the shared blur and saturation.

Destination and Study scope pickers reuse these identities on compact 56px surfaces with indentation
and a quiet tree guide. Destination selection remains single-choice; Study scope retains independent
leaf selection and Folder tri-state selection. Ancestor paths are shown for search results, while
ordinary nested rows rely on their visible hierarchy.

Labelled inline disclosures use a full-width 44px target with a trailing chevron. Content remains
mounted to preserve local choices, becomes inert and hidden to assistive technology when closed, and
enters/exits with native CSS opacity and height transitions. One persistent size observer updates
the natural endpoint; unrelated renders do not cancel motion. This bounded inline-layout exception
keeps surrounding content moving continuously and reverses from the displayed height. Content
changes during opening retarget the endpoint. An 8px horizontal gutter protects field focus halos
during motion. Study setup keeps measured endpoints so confirmed configuration changes animate.
Grammar and saved-work panels settle to natural height with visible overflow, so a nested
expansion does not start a second clipping animation in its parent. Grammar and saved-work details
reveal their content after the height transition, retaining mounted controls and native reversal.
Reduced motion changes visibility immediately.
Note Card previews use this pattern; a type conversion that removes Cards keeps the preview open.

Listening reveals replace the instruction and large playback prompt with an answer-focused group:
target word, adjacent 44px audio control, a subtle divider, and selected supporting fields. The group centers when it
fits and scrolls naturally when it does not; spelling feedback remains in the anchored response area.
The ordinary recognition/Typing prompt-and-answer composition remains unchanged.

Practice entry reserves a line for the saved summary and keeps its progress bar in the bottom padding.
The search and Note list stay at the same position when the server summary arrives, including for
an empty run. Online provisional data retains this card and the
collection toolbar; server-dependent controls are disabled until authority is established.
Active counters show numbers alone with accessible classification labels. Field recipes are
available through setup and a compact Card fields disclosure, rather than repeated in active rounds.
Schedule independence is explained at setup and destructive replacement, not on every primary surface.
Collection headers allow long titles and wrap actions without truncating the collection identity.

### Confirmed writes and perceived responsiveness

Collection creation inserts the confirmed empty Folder/Deck from the write response, then reconciles
ordering and aggregate counts in the background. Failed writes retain the editable dialog and never
insert a row. Study configuration projects settings locally but gates admission until the write
settles, applies the authoritative returned settings, and requests the server-owned plan directly.
It does not require a redundant collection read first. A local projection is never ready evidence.

Controlled built-app probes use 250ms write/read delays. On the same phone-sized Chromium harness,
creation acknowledgement was approximately 487ms in both builds; visibility changed from 1,050–1,067ms
to approximately 558ms. These end-to-end observations include browser automation overhead and are not
production API latency measurements. The baseline configuration probe started admission 59–85ms before
write acknowledgement; the refined flow makes one request after acknowledgement. Its longer measured
ready interval reflects waiting for an authoritative plan, rather than claiming readiness prematurely.
Existing local participation/move feedback remains approximately 25–28ms and temporary scope feedback
approximately 11ms in the same harness. The 700ms autosave and 300ms search batching remain deliberate;
network transport and reconciliation must be measured separately from those timers.

Post-release built-app probes with the same 250ms request delay compare PR #38 with the acceptance
refinement. Three returns to Today fell from 345–359ms to 47–56ms; returning to a confirmed Study mode
fell from 316ms to 14ms; Deck Practice setup fell from 618ms to 44ms. Study plan requests fell from six
to two, Practice reads from two to one, and Note reads from two to one. First readiness remained about
one second (980ms baseline, 991ms refinement): these cache/parallelism improvements do not remove
first-load transport or server latency.
These are controlled browser observations, not physical-iPhone production timings.

The final polish probe compares merged PR #39 with three matched phone Chromium trials, 250ms API
delay and a 100ms cold Note-list module delay. First Study readiness fell from 944–962ms to 441–474ms;
first Deck entry fell from 650–856ms to 342–358ms. Deck readiness requires its own heading and Note,
rather than accepting a row from the previous Library screen. First Library/Settings entry fell
from 362–379ms to 72–105ms. Language, mode and time control feedback remains 14–18ms; new
authoritative configurations still require their transport (323–341ms, essentially unchanged in
this fixture). Card display makes no
planning request. Compatible confirmed configurations remain usable while a superseded request is held.

Actual guarded non-production database routes, with fixture authentication and real RLS, reduced
warm planning from 1,027–1,229ms to 588–620ms and SQL statements from 24 to 9. Planning computation
was 21–27ms before and 22–28ms after; database round trips were the dominant measured cost. This
does not measure production authentication or infrastructure. Public production health probes observed
3.52s first response and 199–206ms warm responses; they cannot establish Study readiness latency.

Temporal tests now measure the whole card boundary as well as the prompt, with keyboard closure
delayed by 250ms. The PR #39 boundary jumped 245–288px between samples; the revised motion follows
an elapsed-time bounded trajectory with intermediate positions in Chromium and WebKit. The geometry
assertions use elapsed frame time, rather than a fixed pixel delta that confuses continuous travel
over a long sampled frame with a discrete jump. In full-glass phone Chromium at 4× CPU slowdown,
four final reveal profiles sampled no frame above 34ms, with eight layout passes and 11–20ms total
layout work per sequence (the intermediate height-animation implementation needed about 26 passes).
Windows WebKit full glass still sampled 107–119ms longest frames, and desktop full-glass Chromium
sampled 50–67ms longest frames. Geometry passes do not establish smooth compositing on those runs.
Repeated disclosure profiles reached 126ms on Windows WebKit and 83ms on desktop, while phone
Chromium sampled 16.8ms. Those platform-specific rendering limitations remain explicit. Final
physical-iPhone acceptance after merged PR #41 confirmed the native keyboard and interaction flows;
it does not erase the measured Windows WebKit/desktop limitations. Mixed 500 Folder/Deck rows
held 59.0–59.3fps using one shared backdrop under the unchanged enforced 55fps budget.
