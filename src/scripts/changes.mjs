// Per-maneuver CMB and CMD.
//
// CMB is PF1's own: `cmb.<id>` is a change target, a data path, and part of the attack
// roll's context. Only its readers live here.
//
// PF1 has a single CMD. A maneuver's CMD is stored as a difference from it, never as a
// total: PF1 assembles CMD in several steps, some of them after changes are applied. The
// totals are getters that read cmd.total when asked, so the order does not matter.

import { CMD_PATH } from './config.mjs';
import { maneuvers } from './registry.mjs';

/** Bonus types that PF1 applies to normal CMD only, never to flat-footed. */
const NORMAL_ONLY = ['dodge', 'haste'];

/** A change slot shaped like PF1's own (documents/actor.mjs, createOverride). */
function emptySlot() {
  const slot = { add: Object.create(null), set: Object.create(null) };
  for (const type of Object.keys(pf1.config.bonusTypes)) {
    slot.add[type] = { value: null, sources: [] };
    slot.set[type] = { value: null, sources: [] };
  }
  return slot;
}

/**
 * Map `cmd.<id>` and `ffcmd.<id>` onto actor data paths.
 *
 * Follows PF1's rule for CMD: a `cmd` change writes both the normal and the flat-footed
 * value unless it is dodge or haste, and `ffcmd` writes only the flat-footed one.
 *
 * PF1 skips a change whose path has no slot in `actor.changeOverrides`, and builds the
 * slots without calling this hook, so a missing slot is added here.
 */
function onChangeTargets(target, result, { type, actor } = {}) {
  if (typeof target !== 'string') return;
  const [key, id] = target.split('.', 2);
  if (!id || (key !== 'cmd' && key !== 'ffcmd') || !maneuvers.has(id)) return;

  const base = `system.${CMD_PATH}.${id}`;
  const paths = [];
  if (key === 'cmd') paths.push(`${base}.delta`);
  if (key === 'ffcmd' || !NORMAL_ONLY.includes(type)) paths.push(`${base}.ffDelta`);
  result.push(...paths);

  const slots = actor?.changeOverrides;
  if (slots) for (const path of paths) slots[path] ??= emptySlot();
}

/** Zero the per-maneuver differences and attach the live totals, on every data preparation. */
function onPrepareBaseData(actor) {
  const cmd = actor.system?.attributes?.cmd;
  // Vehicles compute CMD their own way and are out of scope.
  if (!cmd || actor.type === 'vehicle') return;

  const root = (cmd.maneuvers = {});
  for (const id of maneuvers.ids) {
    const node = { delta: 0, ffDelta: 0 };
    // Enumerable, so roll data's clone carries the values. The empty setters absorb
    // code that merges onto actor data, which would throw on a getter-only property.
    Object.defineProperties(node, {
      total: {
        get: () => (cmd.total ?? 0) + node.delta,
        set: () => {},
        enumerable: true,
        configurable: true,
      },
      ffTotal: {
        get: () => (cmd.flatFootedTotal ?? 0) + node.ffDelta,
        set: () => {},
        enumerable: true,
        configurable: true,
      },
    });
    root[id] = node;
  }
}

/** Context notes registered against `cmb.<id>`. PF1 puts these on the card itself. */
export async function getManeuverNotes(actor, id, rollData) {
  if (!actor || !id) return [];
  return (await actor.getContextNotesParsed(`cmb.${id}`, { rollData })) ?? [];
}

/** Generic CMB plus this maneuver's own bonuses, as PF1 stacked them. */
export function getManeuverCMB(actor, id) {
  const attributes = actor?.system?.attributes;
  if (!attributes) return 0;
  const base = attributes.cmb?.total ?? 0;
  if (!id) return base;
  return base + (attributes.cmb?.[id] ?? 0);
}

/** This maneuver's CMD and flat-footed CMD, falling back to generic. */
export function getManeuverCMD(actor, id) {
  const cmd = actor?.system?.attributes?.cmd;
  if (!cmd) return { total: 0, ffTotal: 0 };
  const node = id ? cmd.maneuvers?.[id] : null;
  return {
    total: node?.total ?? cmd.total ?? 0,
    ffTotal: node?.ffTotal ?? cmd.flatFootedTotal ?? 0,
  };
}

export function registerChanges() {
  Hooks.on('pf1.change.targets', onChangeTargets);
  Hooks.on('pf1.actor.prepareBaseData', onPrepareBaseData);
}
