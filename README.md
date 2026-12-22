# PF1 Combat Maneuvers

PF1 knows the ten combat maneuvers and can give each its own CMB bonus. This module
adds the rest: a defense against a single maneuver, a picker when you click CMB, an item
you can customize for each maneuver, and tags that let other modules target one maneuver.

> **Status:** early development, and not yet tested in a live world.
> See [CHANGELOG.md](CHANGELOG.md) for what has landed.

**Manifest URL:**
`https://github.com/Hamilcarbarcas/pf1-combat-maneuvers/releases/latest/download/module.json`

## Requirements

- **Foundry VTT v14** and **PF1 v12.0** or later.
- **[libWrapper](https://github.com/ruipin/fvtt-lib-wrapper)** (required): used to ask
  for the maneuver when a CMB roll starts.
- **[PF1 Equipment Profiles](https://github.com/Hamilcarbarcas/pf1-equipment-profiles)** (optional):
  tells which weapons are in hand. See [Weapons](#weapons).
- **[roll-bonuses](https://github.com/dmrickey/ckl-roll-bonuses)** (optional): see
  [Targeting maneuvers from other modules](#targeting-maneuvers-from-other-modules).

## Contents

- [What it does](#what-it-does)
- [Rolling a maneuver](#rolling-a-maneuver)
- [Weapons](#weapons)
- [Bonuses to a specific maneuver](#bonuses-to-a-specific-maneuver)
- [Defenses against a specific maneuver](#defenses-against-a-specific-maneuver)
- [Maneuver items and the combat tab](#maneuver-items-and-the-combat-tab)
- [Targeting maneuvers from other modules](#targeting-maneuvers-from-other-modules)
- [Settings](#settings)
- [Updating from Foundry v13](#updating-from-foundry-v13)
- [For module authors](#for-module-authors)
- [Known limitations](#known-limitations)

## What it does

- **Left-click CMB** and pick which maneuver you are attempting, with each option
  showing the modifier that actually applies to it.
- **Disarm, sunder, or trip with a weapon**, with that weapon's bonuses, and buttons on the
  card for dropping it, falling prone, or disarming the target.
- **New change targets**: `CMD vs. Trip` and a flat-footed variant, for all ten core
  maneuvers and any a module adds. They sit beside PF1's own CMB bonus for the maneuver.
- **A Combat Maneuvers category** on the combat tab, with the same `+` button the
  other attack categories have.
- **Automatic tagging** so bonus modules can target one maneuver, or a group of
  them, without hand-editing weapon types.

Nothing is written to any actor until you deliberately customize something. Install
it, change your mind, uninstall it, and your actors are exactly as they were.

## Rolling a maneuver

Click **CMB** on the character sheet. The picker lists every registered maneuver
plus a **Generic** entry, each with its own modifier, and rolls the one you choose
through PF1's ordinary attack pipeline: attack dialog, targets, chat card and all.
Shift-click CMB to skip the attack dialog of the maneuver you pick.

**Generic** is untyped on purpose. It picks up broad CMB bonuses only and is
compared against the target's plain CMD, which is what you want for a maneuver
nobody has written rules for.

The attack card shows the defense that actually applies: attempt a trip against a
target with `+4 CMD vs. Trip` and the card shows the higher number, not their
general CMD.

## Weapons

Some maneuvers can be made with a weapon. Their rows in the picker get a menu with **Unarmed**
and every held weapon that works:

| Maneuver | Weapons | Property |
| --- | --- | --- |
| Disarm | any held melee weapon | Disarm: +2 |
| Sunder | any held melee weapon | Sunder: +2 |
| Trip | only ones with the Trip property | |

The menu starts on the weapon in the main hand, and remembers your last pick for each
maneuver. The roll then gets what applies to that weapon: its enhancement bonus, Weapon Focus,
proficiency, reach. A sunder also rolls the weapon's damage.

"Held" comes from [PF1 Equipment Profiles](https://github.com/Hamilcarbarcas/pf1-equipment-profiles)
when it is active, otherwise from which weapons are equipped. A maneuver used from the combat
tab is unarmed; click CMB to pick a weapon.

### After the roll

With exactly one target, the card offers what the result allows. Only the attacker's owners
and the GM see the buttons, and nothing happens until one is clicked.

| Result | Buttons |
| --- | --- |
| Disarm succeeds | **Disarm**: pick the item the target drops, or two when the CMD is beaten by 10 or more. Unarmed, you can also pick it up. |
| Disarm fails by 10 or more | **Drop** the weapon used |
| Trip fails by 10 or more | **Fall Prone**, or **Drop** the trip weapon instead |

A dropped item is unequipped and stays in its owner's inventory. A natural 20 succeeds and a
natural 1 fails. Disarming a creature you don't own needs a GM connected.

## Bonuses to a specific maneuver

Add a Change to any item and pick a target under **Combat Maneuvers**, where each
maneuver is a collapsible group holding its CMB, CMD, and Flat-Footed CMD. For
Improved Trip, that is `+2 untyped` to CMB in the Trip group.

The CMB bonus is PF1's own, so it stacks with everything else the way an attack bonus
normally does.

Context notes work the same way: a note targeting a maneuver's CMB appears on the card
only when you actually attempt that maneuver.

## Defenses against a specific maneuver

`CMD vs. Trip` and `Flat-Footed CMD vs. Trip` are change targets like any other.
They are stored as a difference from your general CMD, so everything that already
feeds CMD (base, BAB, Strength, size, Dexterity, negative levels) is included
automatically, and you only enter the part that is specific to the maneuver.

In roll data that reads as `@attributes.cmd.maneuvers.trip.total`.

## Maneuver items and the combat tab

Each maneuver can have its own item, so you can customize one the way you would any
other attack: change the ability score it uses, add damage, attach notes, hang
script calls on it.

Every core maneuver comes with a description and effect notes for its outcomes,
such as `Target prone on success` for Trip. The notes appear on the attack card
whether or not the maneuver has an item yet. On an existing maneuver item they fill in only
where the description or notes are empty, so your own text is never replaced.

Those items are created **on demand**. With the sheet in Edit mode, the list icon in the
**Combat Maneuvers** header on the combat tab opens the manager. It lists every maneuver,
and editing one creates its item. Until then nothing exists, and rolling a maneuver you
have never customized works exactly as if it did.

Once an item exists it behaves like any other attack, and always shows under **Combat
Maneuvers** on the combat tab. Delete it to go back to the plain maneuver.

Creating a **custom** maneuver works exactly like creating a custom attack: use the `+` on
the Combat Maneuvers category. For a variant of an existing maneuver, set **Combat
Maneuver** on its action, and it gets that maneuver's bonuses, tags, and defense. The
picker lists it by name beside the plain one.

## Targeting maneuvers from other modules

Every maneuver item is tagged with a **weapon base type** matching its name (`Trip`,
`Bull Rush`, `Dirty Trick`) and with a **weapon group**:

| Group | Maneuvers |
| --- | --- |
| **Deft Maneuvers** | Dirty Trick, Disarm, Reposition, Steal, Trip |
| **Powerful Maneuvers** | Bull Rush, Drag, Overrun, Sunder |
| *(none)* | Grapple |

Grapple is in neither group on purpose: it sits outside the deft/powerful split,
and a group of one would add nothing its `Grapple` base type does not already give
you. Its icon carries a third accent color to make that visible.

That makes them targetable by roll-bonuses' **weapon type** and **weapon group**
targets with no further setup, including the Elephant in the Room feat-tax groupings
that rely on them. If you were tagging attack items by hand to get this, you can
stop; the module keeps the tags in sync with the registry.

Tags are derived from the maneuver's id, not from its translated name, so they are
the same on every client and keep matching regardless of language.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| Offer a generic maneuver | on | Adds the untyped **Generic** entry to the picker. |
| Prompt on CMB click | on | Off: PF1's own attack dialog opens, with the maneuver as its action. |
| Keep maneuver tags in sync | on | Maintains each item's weapon type and groups. Turn off if you curate them by hand. |

## Updating from Foundry v13

Which maneuver an item is used to be stored by this module; it is now PF1's own **Combat
Maneuver** setting on the item's action. The first time a GM loads the world, existing
items are changed over. For compendiums, unlock them and run in the console:

```js
await game.pf1CombatManeuvers.migrate({ packs: true, dryRun: false });
```

Without `dryRun: false` it only lists what it would change.

Maneuver items that were hidden from the combat tab show there now: PF1 v12 has no
setting to hide an attack.

## For module authors

The API lives at `game.pf1CombatManeuvers` from `init` on.

```js
Hooks.once('pf1CombatManeuvers.register', (registry) => {
  registry.register('my-module', 'hamstring', {
    name: 'MYMODULE.Hamstring',
    img: 'icons/svg/falling.svg',
    activation: { type: 'standard', unchained: { cost: 2, type: 'action' } },
    weaponGroups: ['Deft Maneuvers'],
    description: '<p>Rules text shown on the item.</p>',
    notes: { effect: ['Target @Condition[prone] on success.'] },
    // baseType defaults to the id written out plainly: "Hamstring".
    // Can be made with a held melee weapon. `required`: only with that property.
    weapon: { property: 'trp', required: true, bonus: 0, damage: false },
  });
});
```

Registering a maneuver also registers it with PF1 (`pf1.registry.actions.maneuver`), and
gives you its change targets, its picker entry, its combat tab support and its tagging. A
maneuver registered straight with PF1 shows up here too, without tags or notes of its own.

Useful entry points:

| Call | Returns |
| --- | --- |
| `getManeuverCMB(actor, id)` | Total CMB for that maneuver. |
| `getManeuverCMD(actor, id)` | `{ total, ffTotal }` for that maneuver. |
| `getManeuverId(item, action)` | The maneuver an action performs, or `null`. Without `action`, only when all the item's actions perform the same one. |
| `findManeuverItem(actor, id)` | The materialized item, or `null`. |
| `getOrSynthesize(actor, id, { weapon })` | An item to roll, materialized or temporary. With `weapon`, a temporary copy of that weapon that rolls the maneuver. |
| `maneuverWeapons(actor, id)` | The held weapons the maneuver can be made with. |
| `defaultWeapon(actor, id)` | The one the picker starts on, or `null` for unarmed. |
| `materialize(actor, id)` | Creates the real item and returns it. |
| `prompt(actor, token)` | Opens the picker; resolves to the chosen option or `null`. |

## Known limitations

- **A maneuver-specific bonus and a general one of the same type will stack**, where
  the rules say they should not. A `+2 enhancement` to CMD and a `+2 enhancement` to
  CMD vs. trip come to `+4`. In practice almost nothing grants both halves of one
  bonus type.
- **Nothing resolves a maneuver for you.** The card shows your result and the
  target's applicable CMD side by side. The disarm and trip buttons compare the two, but
  concealment, a flat-footed target, and other cases are still for the table to judge.
- **Grapple's branches are not modeled.** Attempting a grapple works; the states
  that follow from one (pin, move, tie up, release) are a planned phase.
- **No compendium ships.** Maneuver feats need their Change entered by hand for now.
- **Descriptions and notes can't be edited for all actors at once.** Edit them per
  item for now.
- **Vehicles are out of scope.** They compute CMD through a separate path.

## License

[GPL-3.0](LICENSE).
