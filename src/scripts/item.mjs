// Maneuver identity, lookup, materialization and trait sync.
//
// Which maneuver an item is comes from PF1's own `maneuverType` on its actions.
//
// Actors start with no maneuver items. Rolling a maneuver without one builds a throwaway
// item parented to the actor, the way ActorPF#rollAttack does, so bonuses, defenses and
// roll-bonuses targeting work as they would for a real one. A real item is created only
// when the user customizes something.

import { SUBTYPE } from './config.mjs';
import { maneuvers } from './registry.mjs';
import { withWeapon } from './weapons.mjs';

/**
 * Maneuver id of an action, or of an item whose actions all do the same maneuver.
 *
 * Pass the action whenever one is in use: PF1's CMB roll is one item with an action per
 * maneuver, and a weapon may carry a trip action beside its attack.
 *
 * @param {ItemPF} item
 * @param {pf1.models.components.Action} [action]
 * @returns {string|null}
 */
export function getManeuverId(item, action = null) {
  if (action) return (action.isCombatManeuver && action.maneuverType) || null;
  if (!item?.actions?.size) return null;
  const ids = new Set([...item.actions].map((a) => (a.isCombatManeuver && a.maneuverType) || null));
  return ids.size === 1 ? [...ids][0] : null;
}

/** Is this item a maneuver of any kind, registered or hand-made? */
export function isManeuverItem(item) {
  return item?.type === 'attack' && (item.system?.subType === SUBTYPE || !!getManeuverId(item));
}

/** Every maneuver item on an actor, hand-made ones included. */
export function getManeuvers(actor) {
  if (!actor) return [];
  return actor.items.filter((i) => isManeuverItem(i) && !i.inContainer);
}

/**
 * The materialized item for one maneuver, if the actor has one.
 *
 * With several, such as "Trip" beside a hand-made "Shield Trip", the one still named
 * after the maneuver is used.
 */
export function findManeuverItem(actor, id) {
  if (!actor || !id) return null;
  const items = getManeuvers(actor).filter((i) => getManeuverId(i) === id);
  if (items.length < 2) return items[0] ?? null;
  const label = maneuvers.get(id)?.label;
  return items.find((i) => i.name === label) ?? items[0];
}

/** Maneuver items the registry's own rows do not cover: one-offs and variants. */
export function getCustomManeuvers(actor) {
  return getManeuvers(actor).filter((i) => {
    const id = getManeuverId(i);
    return !id || !maneuvers.has(id) || findManeuverItem(actor, id) !== i;
  });
}

/** Attack ability for a maneuver: the entry's override, else the actor's CMB ability. */
function attackAbility(actor, entry) {
  return entry.ability || actor?.system?.attributes?.cmbAbility || 'str';
}

/** The single action a maneuver item carries. */
function buildAction(actor, entry) {
  const data = {
    name: entry.label,
    actionType: entry.actionType,
    maneuverType: entry.id,
    ability: { attack: attackAbility(actor, entry) },
    activation: foundry.utils.deepClone(entry.activation),
    notes: foundry.utils.deepClone(entry.notes),
  };
  return new pf1.models.components.Action(data).toObject();
}

/** Full item data for a maneuver, used for both synthesis and creation. */
export function buildManeuverData(actor, entry) {
  return {
    name: entry.label,
    type: 'attack',
    img: entry.img,
    system: {
      subType: SUBTYPE,
      description: { value: entry.description },
      // These two are what roll-bonuses matches on.
      baseTypes: entry.baseType ? [entry.baseType] : [],
      weaponGroups: [...entry.weaponGroups],
      proficient: true,
      actions: [buildAction(actor, entry)],
    },
  };
}

/** A temporary, unsaved maneuver item parented to the actor. */
export function synthesize(actor, id) {
  const entry = maneuvers.get(id);
  if (!entry) return null;
  return new Item.implementation(buildManeuverData(actor, entry), { parent: actor });
}

/** Create the real embedded item for a maneuver, or return the existing one. */
export async function materialize(actor, id) {
  const existing = findManeuverItem(actor, id);
  if (existing) return existing;

  const entry = maneuvers.get(id);
  if (!entry) return null;
  if (!actor.isOwner) {
    ui.notifications.warn(game.i18n.format('PF1CM.Warning.NoPermission', { name: actor.name }));
    return null;
  }

  const created = await actor.createEmbeddedDocuments('Item', [buildManeuverData(actor, entry)]);
  return created?.[0] ?? null;
}

/**
 * The item to roll for a maneuver: the real one if it exists, else a throwaway.
 *
 * With `weapon`, one of `maneuverWeapons(actor, id)`: a temporary copy of that weapon carrying
 * the maneuver's action.
 */
export function getOrSynthesize(actor, id, { weapon = null } = {}) {
  const item = findManeuverItem(actor, id) ?? synthesize(actor, id);
  return item && weapon ? withWeapon(item, id, weapon) : item;
}

/**
 * Every weapon group this module hands out.
 *
 * A group in this set but absent from an entry's own list is a stale assignment and gets
 * cleared. Groups outside the set were added by the user and are never touched.
 */
function managedGroups() {
  const set = new Set();
  for (const entry of maneuvers) for (const group of entry.weaponGroups) set.add(group);
  return set;
}

const sameTags = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

const isBlank = (list) => !(list ?? []).some((n) => String(n ?? '').trim());

/** Registry description and notes for fields an item has left empty. */
function fillBlankText(source, entry) {
  const update = {};
  if (entry.description && !String(source.description?.value ?? '').trim()) {
    update['system.description.value'] = entry.description;
  }

  const [actionId, action] = Object.entries(source.actions ?? {})[0] ?? [];
  for (const key of ['effect', 'footer']) {
    if (!actionId || !entry.notes[key].length || !isBlank(action.notes?.[key])) continue;
    update[`system.actions.${actionId}.notes.${key}`] = [...entry.notes[key]];
  }
  return update;
}

/**
 * Bring a maneuver item's tags back in line with its registry entry.
 *
 * Touches the two tag lists and an empty description or empty notes, nothing else.
 */
export async function syncTraits(item) {
  const id = getManeuverId(item);
  const entry = id ? maneuvers.get(id) : null;
  if (!entry || !item.isOwner) return false;

  // Read from source: both lists are Sets once prepared.
  const source = item._source.system;
  const update = {};

  const baseTypes = [...(source.baseTypes ?? [])];
  if (entry.baseType && !baseTypes.includes(entry.baseType)) {
    update['system.baseTypes'] = [...baseTypes, entry.baseType];
  }

  const oldGroups = [...(source.weaponGroups ?? [])];
  const managed = managedGroups();
  const groups = oldGroups.filter((g) => !managed.has(g) || entry.weaponGroups.includes(g));
  for (const g of entry.weaponGroups) if (!groups.includes(g)) groups.push(g);
  if (!sameTags(groups, oldGroups)) update['system.weaponGroups'] = groups;

  Object.assign(update, fillBlankText(source, entry));

  if (foundry.utils.isEmpty(update)) return false;
  await item.update(update);
  return true;
}

/** Sync every materialized maneuver on an actor. */
export async function syncActorTraits(actor) {
  let changed = false;
  for (const item of getManeuvers(actor)) {
    if (await syncTraits(item)) changed = true;
  }
  return changed;
}
