# Blueprint becomes Mechlist: design

Date: 2026-12-14. Owner's direction, with an identity sheet of four candidate
brands attached: "i'm officially changing the name of the project/brand/website
from Blueprint (old) to Mechlist (new - chance we change it again soon) … i
like everything about mechlist OUTSIDE of the icon/logo … keep everything about
mechlist including the color scehem, etc. please implement this in full - i
will also be changing the website to mechlist.ai".

The owner first asked for that sheet's Shiftmill rotor as the icon, then, the
same day, sent a second sheet of twelve symbols: "lets use this branding/icon
symbols instead of shiftmill - keep mechlist the name though - stub (#1) being
the main icon that shows up everywhere". The logo is the Stub.

Two more things from the owner the same day. On the name: "Mechlist might
change so whatever we do - make it so we can change the name of the startup
very easily everywhere - still i want to keep all the branding here - i really
like #1 and #7" (#7 is the Hard hat). On the Stub, once it was on the site: "in
some ways this 'stub' logo looks a bit TOO close to just a ticket, not a robot
(robot eyes) - can i see a few different variations that make it just a BIT
(not too much change) more obvious that its kinda both?" Shown seven, the owner
chose the one with bigger eyes and an antenna: "lets go C for now".

Choices the owner did not make are marked **(agent's call)** so the owner can
overrule them.

## Why

The product has a new name and a new identity. Everything a person sees should
carry it. The name may change again soon, so changing it a second time has to
be cheap. The address will change, but not today, and a link in an email has
to open on the day it is sent.

## Goals

1. Every sentence a person reads names the product Mechlist.
2. The logo is the Stub (a tilted job ticket with two eyes punched in it and
   an antenna on its top edge) in Mechlist's orange beside the Mechlist
   wordmark. The browser-tab icon is the Stub alone; the app icon is the Stub
   in ink on an orange tile. (Later the same day the mark became the Worker
   bee from the owner's Fullshift symbol sheet, then Twin; see **Logo** below.)
3. The site, the emails and the link-preview image use Mechlist's colours the
   way the sheet's two concept screens use them.
4. The site's address is written once, the app works on mechlist.ai as well as
   the old address, and switching is one command plus dashboard steps only the
   owner can do.
5. The next rename is one command, and so is a change of symbol.

## Not in this work

- The company. Blueprint Robotics, Inc. is the legal entity; its name, postal
  address and mailboxes stay.
- Terms, privacy pages and every statement a person agreed to. They keep the
  words they were approved with, in which "Blueprint" is the defined name of
  the company. New versions that say Mechlist need wording the owner approves.
- Text-message wording. The consent to be texted names Blueprint, and the
  carrier registration is under that name.
- The switch of the canonical address and of the email addresses. Both wait
  for the owner: the first for mechlist.ai serving the site, the second for
  the mail provider verifying the new domain.
- Internal names nobody sees: environment variables, headers, storage keys,
  schema ids, the hosting and database project names, the repository names.
- The typeface. **(agent's call)** The sheet sets Mechlist in Inter, which is
  also its neutral text face for all four candidate brands; the site stays on
  Schibsted Grotesk, a close relative. A swap would move every line break on
  the site and is offered to the owner as a separate choice.

## Approaches

**The name.** Three ways:

- *Edit by hand.* Works once; the next rename costs the same again.
- *One constant read everywhere.* Cheap to change, but about 600 sentences, the
  static files crawlers read, and the tests that check whole sentences would
  all have to be rebuilt around a variable.
- *A rename command* (`scripts/brand/rename.mjs`) that rewrites the name as a
  word in copy, static files and tests, and knows what to leave: the legal
  entity, frozen legal wording, internal names, history. **Chosen**: the
  sentences stay plain sentences, the guards keep checking real words, and the
  next rename is one run. The few places that already build text from a
  constant (page titles, the email sign-off, the From name) read `BRAND.name`.

**The logo under another name.** The first build drew the eight letters of
"Mechlist" and the Stub as fixed shapes, so a new name would have needed a new
drawing by hand. Two ways to avoid that: set the name in a web font beside the
symbol, or keep the sheet's own drawn letters and draw any name from them.
**Chosen**: the sheet's letters. The sheet's letter table (70 characters and
their spacing) and its symbols are kept as data, and the logo, the icons, the
email logo and the share card are all drawn from the name and the symbol's id.
The owner keeps the branding they chose under any name.

**The colours.** Two ways: repaint each stylesheet, or change the values of the
`--site-*` tokens every stylesheet already points at. **Chosen**: the tokens.
Their names said "green" and "amber", so they are renamed by role first
(`--site-action`, `--site-link`, `--site-accent` and their relatives), then
given Mechlist's values. Colours written outside the tokens (drawings, emails,
four pages the server writes as a string) are brought to the same palette.

**The address.** Switch now, or prepare and switch later. **Chosen**: later.
Switching before mechlist.ai serves the site would break every emailed link.
The address moves into `BRAND.origin`; the app accepts both hosts; the switch
is `scripts/brand/move-origin.mjs` and the steps in
`docs/runbooks/move-the-site-address.md`.

## The design

`client/src/data/brand.ts` holds the name, the previous names, the symbol's id,
the canonical address, the hosts the site answers on, the dated paths of the
share image and the email logo, and the identity's five colours.

**One command.** `node scripts/brand/set-brand.mjs --name <Name>` changes the
name, `--mark <symbol id>` the symbol, and both together do both. It updates
`brand.ts`, runs the rename over the copy, redraws the logo and every image
under new dated filenames, and ends with the list of what it leaves for a
person: the legal pages and agreed statements, the text-message wording, the
sender name set on the host, the address. It refuses a name the letter table
cannot draw.

**Colours** (from the sheet): ink `#181A19`, paper `#F8F6EE`, orange `#FF572E`,
peach `#FDC6AA`, deep orange `#B5310B`. As the concept screens use them: ink
text; ink primary buttons with light text; white secondary buttons and text
fields with an ink line; paper for quiet tiles and panels;
peach for the chosen tile; orange only in the logo, the headline's final
period and small marks. Orange is about 3:1 on white, so it is never text.
Corners go from 9 px to about 5 px, as the sheet draws them. **(agent's
calls)**: text that was green is ink (links in sentences stay underlined) and
turns deep orange on hover; the error red moves to a crimson so an error does
not look like the brand; the purple focus ring stays, because it shows on
every colour in the palette. The page's own ground was first made white, as
the concept screens draw it; the owner, on seeing it: "we dont need to make the
background of the site white - we can keep it what it was". It is the earlier
`#fffefa` again.

**Logo.** The Stub and the wordmark are drawn inline in the header, as the old
mark was, so they are in the first paint. The second sheet builds a lockup from
the same letter shapes as the first sheet's Mechlist wordmark, with its own
spacing; the lockup follows the second sheet. `scripts/brand/symbols.json`
holds the sheet's twelve symbols and the seven Stub variations the owner was
shown (`stub-eyes-antenna` is the one chosen; `stub` is the sheet's own and
`hard-hat` the other the owner likes); `scripts/brand/glyphs.json` holds the
letters. `scripts/brand/drawing.mjs` writes `brandDrawing.ts` from the name and
the symbol, and a test fails when that file is stale. Image files (icons, the
share card, the email logo) are rendered from the same drawing by
`scripts/brand/render-assets.mjs`. The share card and the email logo get dated
filenames so preview services and mail clients fetch the new ones; emails
already sent keep the old logo. The Hard hat is available as a symbol and is
not placed anywhere.

Later on 2026-12-14 the owner sent a Fullshift symbol sheet of nine marks and
asked to keep three of them (#1 First pick, #3 Day & night, #6 Worker bee) and
the Stub on hand as options, with the Worker bee as the mark for now.
`symbols.json` has the three as `first-pick`, `day-night` and `worker-bee`,
and `BRAND.mark` is `worker-bee`. That sheet draws its marks a little
differently, so a symbol may carry its own values: a simpler drawing for 24 px
and under (`small`, used by the browser tab's icons), its scale in the lockup
about the box's centre (`lockupScale`: 0.95, 0.9 and 0.96), the gap after the
mark's box (`lockupGap`: 12 units, against the first sheet's 18), and the app
icon's colour and scale (`appIconFill`, `appIconScale`: white with the box at
0.684 of the orange square). A symbol without them, such as the Stub, keeps
the first sheet's rule: its own drawing at every size, scale 1, a gap of 18,
and ink at 0.74 on the app icon. The second sheet also spaces "ul", "ls" and
"sh" a little tighter or looser than the default gap; `glyphs.json` has those
three pairs, which do not touch "Mechlist".

Then the owner chose Twin, the worker bee with a robot's head (two slot eyes
and two antennae), "basically showing it has something to do with robotics",
and it is the mark now: `BRAND.mark` is `twin`. Its drawing is the owner's own,
from their file of 2026-12-14; its small drawing was made here from it, with
wider eyes and thicker antennae so both survive at tab size. It takes the
Worker bee's values: scale 0.96 and a gap of 12 in the lockup, white at 0.684
on the app icon. The Worker bee, First pick, Day & night and the Stubs stay in
`symbols.json` as options.

The owner also sent the logo as an animation, "Twin puts the dot on the i",
and chose it for the header with an orange dot. Since the animation ends with
the dot on the "i" in orange, the still logo's dot is orange everywhere: in
`glyphs.json` the dots of "i" and "j" are a separate `accent` part of the
letter, drawn in the accent in the header, `brand/wordmark.svg`, the email
images and the share card. Those images got new dated names through
`set-brand.mjs --redate`, which re-dates and redraws without a change of name
or symbol.

The animation plays in the home page's header only, once a visit (the tab's
session storage), about a second after the page settles and only while the
tab is shown; never under reduced motion or in a browser that does not draw
SVG animation. It is an overlay loaded in its own chunk, so the first paint
and the layout are the still logo's; while it plays the still mark and dot
are hidden and the letters stay. Its first and last frames are the still
logo. The owner's file (`scripts/brand/motion.json`, its 141 frames over 5.6
s) is fitted to the header by `scripts/brand/motion.mjs`, which
`drawing.mjs` runs to write `client/src/components/site/brandMotion.ts`:
the file is placed by its wordmark, the bee's rest pose is corrected to the
still mark's, fading out over its first and last 30 units of travel, and
the flight is lowered to fit the header. The owner's flight rises about 60
units above the letters; the header has 60 to 84 units above and below the
mark's box, depending on the width (60 between 581 and 800 px). Lowering
toward the dot's resting line brought the carried dot down onto the "h", so
the flight is lowered toward the line just clear of the letters' tops
(heights kept at 0.12 of the file's above it), and the bee is scaled down
where its top would come closer than 2 px to the header row's top at any
width (to about 0.53 at the least; the 581 to 800 px band decides it). If the
overlay's chunk fails to load, the still logo stays and the tab may try
again on a later home page. The carried dot passes the letters with at
least 2.7 units clear. The animation is drawn for Fullshift and Twin: for any
other name or symbol `brandMotion.ts` holds none and `set-brand.mjs` says so.

**Legal and consent text beside the new name.** A page under the Mechlist name
still shows a consent line that says Blueprint, and the footer names Blueprint
Robotics, Inc. That is accurate, and it is the owner's to change.

## Left to the builders

The rename command's skip rules, the exact token names, the logo's sizes at
each breakpoint, the drawings' recolouring, and how sign-in behaves on the new
host with the fewest dashboard steps.
