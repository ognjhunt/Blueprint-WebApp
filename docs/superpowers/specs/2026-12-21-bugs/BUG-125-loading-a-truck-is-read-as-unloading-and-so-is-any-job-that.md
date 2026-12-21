# BUG-125: Loading a truck is read as "Unloading", and so is any job that only mentions a truck; the site's own "trailer-loading" example included

- **Severity:** P3
- **Area:** Shared reading and wording rules
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

`/post` says "We read this as **Unloading**" and asks "What it unloads", "From where to where" for "Load parcels from the conveyor into a trailer, stacked floor to ceiling." (one of the twelve sentences the home box types; Tab puts it in the box), "Pack orders and load them on the truck", "Mop the floors in our warehouse after the trucks leave" and "Wash our delivery trucks". The labels go into the posted description ("What it unloads: …"), and the kind goes with the private request and picks the example numbers and hints.

## What should happen

The rules' own comment (lines 70-75): "each is a verb or a noun of that kind of work: 'linens' or 'clean' alone say nothing". A truck alone says nothing either; loading is not unloading. Nearest kinds: transport for loading (Move/Carry … to is already "transport"), cleaning and packing for the others.

## Cause

The bare nouns `trucks?` and `trailers?` are in the first rule that is tried.

Where: client/src/lib/jobDetailKinds.ts:78 (`RULES`, "unloading": `\btrailers?\b`, `\btrucks?\b`, first in the list), 91-122; client/src/lib/jobExamples.ts (`MORE_TYPED_STARTERS["trailer-loading"]`); shown by client/src/components/site/PostEstimate.tsx:51-65 (`KindReadLine`) and the four detail labels

## When it happens

Ordinary warehouse descriptions. A person can press "Change", and the model review corrects the kind when it answers and no detail is typed, so it is a wrong first reading, not a stuck one.

## Evidence

`repro/11-shared-lib/kinds2.ts`
```
Load parcels from the conveyor into a trailer, stacked floor to ceiling. => Unloading
Pack orders and load them on the truck. => Unloading | What it unloads
Mop the floors in our warehouse after the trucks leave. => Unloading | What it unloads
```

Existing guards and tests looked at: client/tests/lib/jobDetails.test.ts:86-116 pins the kinds (the only trailer row has "Unload"); typedExampleGoals.test.ts compares the fuller text with the sentence only, so it passes with the wrong kind.

## Proposed fix

Need an unloading word with the vehicle ("unload", "off/from/out of the truck|trailer|container", "empty the trailer"), and add `load(s|ing) … (into|onto|on) … (truck|trailer|container|van)` to transport after the machine rule. Trap: "Unload floor stacked cartons from trailers" (jobCheck.test.ts:161) must stay unloading.

## Acceptance checks

- [ ] The trailer-loading example is not "Unloading"
- [ ] "Mop the floors … after the trucks leave" is Cleaning
- [ ] "Take cartons off the truck" stays Unloading
- [ ] The existing table still passes.

## Related

- [BUG-060](BUG-060-fold-clean-towels-and-linens-the-sites-own-laundry-example.md): a kind of job read wrongly
