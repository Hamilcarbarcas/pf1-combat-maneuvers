// Shared identifiers and the writes this mod makes into pf1.config.
//
// The writes are split across two hooks.
//
// `init`: pf1.config.sheetSections must be filled before PF1's own `setup` pass, which
// stamps id/category/path onto every section and localizes its label.
//
// `setup`: maneuver names are translated by then, and the CMD target labels contain them.

import { maneuvers } from './registry.mjs';
import { registerGroupResolver } from '../common/picker/grouped-picker.mjs';

export const MODULE_ID = 'pf1-combat-maneuvers';

/** Chat message flag naming the maneuver an attack card was rolled for. */
export const CARD_FLAG = 'maneuver';

/** Attack subtype of maneuver items. Matches no stock combat-tab section. */
export const SUBTYPE = 'maneuver';

/** Key of the combat-tab section, and of PF1's change and note category. */
export const SECTION_ID = 'combatManeuver';

/** Root of the per-maneuver CMD differences, relative to actor `system`. */
export const CMD_PATH = 'attributes.cmd.maneuvers';

/** Sort bases, right after PF1's generic cmd and ffcmd targets. */
const SORT = { cmd: 151_500, ffcmd: 152_500 };

/** Row order inside a maneuver's picker group. */
const GROUP_ORDER = { cmb: 0, cmd: 1, ffcmd: 2 };

/** Register the attack subtype and the combat-tab section. Runs at `init`. */
export function registerEarlyConfig() {
  const cfg = pf1.config;

  cfg.attackTypes[SUBTYPE] = `PF1.Subtypes.Item.attack.${SUBTYPE}.one`;

  cfg.sheetSections.combat[SECTION_ID] = {
    label: 'PF1CM.Section',
    filters: [{ type: 'attack', subTypes: [SUBTYPE] }],
    interface: { create: true },
    create: { type: 'attack', system: { subType: SUBTYPE } },
    // Between the stock natural attacks (2_000) and class features (3_000) sections.
    sort: 2_500,
  };
}

/** Register the CMD change and note targets, and group every maneuver's rows. Runs at `setup`. */
export function registerChangeTargets() {
  const cfg = pf1.config;
  const short = {
    cmb: game.i18n.localize('PF1CM.TargetShort.CMB'),
    cmd: game.i18n.localize('PF1CM.TargetShort.CMD'),
    ffcmd: game.i18n.localize('PF1CM.TargetShort.FFCMD'),
  };

  // One picker group per maneuver (common/picker/grouped-picker.mjs).
  const group = (key, maneuver) => ({ group: maneuver, shortLabel: short[key], groupOrder: GROUP_ORDER[key] });

  maneuvers.all().forEach((entry, index) => {
    const maneuver = entry.label;
    const cmd = game.i18n.format('PF1CM.Target.CMD', { maneuver });
    const ffcmd = game.i18n.format('PF1CM.Target.FFCMD', { maneuver });
    // PF1's generic CMD targets refuse haste bonuses; these follow.
    const types = { exclude: ['haste'] };

    cfg.buffTargets[`cmd.${entry.id}`] = {
      label: cmd,
      category: SECTION_ID,
      sort: SORT.cmd + index,
      types,
      ...group('cmd', maneuver),
    };
    cfg.buffTargets[`ffcmd.${entry.id}`] = {
      label: ffcmd,
      category: SECTION_ID,
      sort: SORT.ffcmd + index,
      types,
      ...group('ffcmd', maneuver),
    };
    cfg.contextNoteTargets[`cmd.${entry.id}`] = { label: cmd, category: SECTION_ID, ...group('cmd', maneuver) };
  });

  // PF1 adds the `cmb.<id>` rows itself, outside pf1.config.
  registerGroupResolver((key) => {
    if (!key?.startsWith('cmb.')) return null;
    const entry = maneuvers.get(key.slice(4));
    return entry ? group('cmb', entry.label) : null;
  });
}
