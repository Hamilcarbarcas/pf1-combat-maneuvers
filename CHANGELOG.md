# Changelog

## Unreleased

**Needs Foundry v14 and PF1 v12.** Maneuver items made on v13 are changed over the first
time a GM opens the world; the README has the call for compendiums.

### Changed for Foundry v14 and PF1 v12
- **Which maneuver an item is comes from PF1's own Combat Maneuver setting** on its action.
  A maneuver made by hand with that set gets the maneuver's bonuses, tags, and defense.
- **PF1's maneuver registry is the source.** Maneuvers registered here are registered with
  PF1 too, and the other way around. The `CMB` targets are PF1's.
- **Customized maneuvers always show on the combat tab.** PF1 v12 has no setting to hide an
  attack, so the checkbox on the item and in the manager is gone. The manager's icon shows in
  the sheet's Edit mode.
- With the prompt off, clicking CMB opens PF1's attack dialog with the maneuver as its action.
- The prompt also opens for CMB macros, and Shift-click on CMB skips the attack dialog.
- Any maneuver card shows the maneuver's own CMD, not only cards from this module's items.
- Modules register maneuvers on the new `pf1CombatManeuvers.register` hook, and the API is
  there from `init`.
- Tags are written once, by the client that made the change.

### Added
- **Weapon maneuvers.** Disarm and sunder with any held melee weapon, and trip with a trip weapon:
  the prompt has a menu for it, and the roll gets that weapon's enhancement bonus, Weapon Focus,
  and reach. Disarm and sunder weapons add their +2, and a sunder rolls the weapon's damage.
- **Buttons for what a disarm or trip leads to:** drop the weapon or fall prone after failing by 10 or
  more, and take one or two items out of the target's hands after a disarm. Nothing is automatic.
- **Maneuver groups in the target picker.** The Combat Maneuvers category of the change
  and context-note target picker folds into one collapsible group per maneuver (CMB, CMD,
  Flat-Footed CMD), with a search box. The shared grouped picker is vendored, so it works
  without any other module.
- Initial implementation. Combat maneuvers become individually addressable: each has
  its own identity, its own bonuses, its own defense, and its own way to be rolled.
- **Maneuver registry** with the ten core maneuvers (bull rush, dirty trick, disarm,
  drag, grapple, overrun, reposition, steal, sunder, trip). Modules can register their own.
- **Per-maneuver CMD and flat-footed CMD change targets** (`CMD vs. Trip`), stored
  as a difference from general CMD so base, BAB, Strength, size, Dexterity and
  negative levels are all included without being re-entered.
- **Maneuver picker on the CMB button.** Left-clicking CMB lists every maneuver plus
  an untyped **Generic** entry, each showing the modifier that actually applies, and
  rolls the chosen one through PF1's ordinary attack pipeline.
- **Maneuver manager on the Combat Maneuvers section header.** Lists every maneuver
  with an edit button, which creates the underlying item.
- **Combat Maneuvers category on the combat tab**, with the same `+` create button
  the other attack categories have, so custom maneuvers are made the same way custom
  attacks are.
- **Attack cards show the applicable defense.** A maneuver attack against a target
  with a maneuver-specific CMD shows that number rather than their general CMD.
- **Automatic roll-bonuses tagging.** Maneuver items carry a weapon base type named
  after the maneuver (`Trip`, `Bull Rush`) and a **Deft Maneuvers** or **Powerful
  Maneuvers** weapon group, making them targetable by roll-bonuses' weapon-type and
  weapon-group bonuses with no setup. Tags derive from the maneuver's id rather than
  its translated name, so they match on every client.
- **Descriptions and effect notes.** Each core maneuver carries a description and
  effect notes for its outcomes, on both rolled and created items. Maneuver items
  created before this get them filled in where those fields are still empty.
- Settings for the generic entry, whether CMB prompts at all, and whether tags are
  kept in sync.
- API at `game.pf1CombatManeuvers`, with a `pf1CombatManeuvers.ready` hook.

### Changed
- **Disarm's and trip's text follows the current rule:** failing by 10 or more costs you the weapon or
  your footing, instead of any failure giving the target a free attempt. Items that already have
  the old text keep it.
- The Combat Maneuvers section on the combat tab sits below Natural Attacks rather than
  at the top.

### Fixed
- The module ships its own icon set rather than borrowing the system's, whose white
  glyphs on transparency are invisible against a light sheet. The shipped icons are white on near-black, with a border tinted by
  weapon group so Deft, Powerful and ungrouped maneuvers are separable at a glance.

### Notes
- Nothing is written to an actor until a maneuver is deliberately customized, so
  there is no installed state and nothing to clean up on uninstall.
- Requires libWrapper, for one wrapper.
