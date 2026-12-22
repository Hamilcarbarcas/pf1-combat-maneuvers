// Which weapon a maneuver is made with, and the item that rolls it.
//
// A maneuver's `weapon` rule (registry.mjs) says whether it can use one. The roll runs on a
// temporary copy of the weapon carrying the maneuver's action, under the weapon's own id, so
// PF1 and roll-bonuses add everything that applies to that weapon: enhancement, proficiency,
// Weapon Focus, bonuses to one item.

import { MODULE_ID } from './config.mjs';
import { maneuvers } from './registry.mjs';

/** Actor flag: maneuver id -> the weapon last used for it, '' for unarmed. */
const CHOICE_FLAG = 'weapons';

const profiles = () => {
  const module = game.modules.get('pf1-equipment-profiles');
  return module?.active ? module.api : null;
};

/**
 * What the actor holds, main hand first. Without pf1-equipment-profiles: every equipped weapon.
 *
 * @param {Actor} actor
 * @returns {{item: ItemPF, side: 'main'|'off'|'both'}[]}
 */
export function heldItems(actor) {
  const hands = profiles()?.hands;
  const held = [];
  for (const item of actor?.items ?? []) {
    if (hands) {
      const usage = hands.usage(item);
      if (usage?.hands > 0) held.push({ item, side: usage.side });
    } else if (item.type === 'weapon' && item.system.equipped && !item.inContainer) {
      held.push({ item, side: item.system.held === 'oh' ? 'off' : 'main' });
    }
  }
  return held.sort((a, b) => (a.side === 'off') - (b.side === 'off'));
}

/** Both ends of a double weapon are one object: its main end stands for it. */
export const wholeItem = (item) => profiles()?.double?.mainEndOf(item) ?? item;

/** `item` and, for a double weapon, its other ends. */
export const itemParts = (item) => [item, ...(profiles()?.double?.endChildrenOf(item) ?? [])];

const meleeAction = (item) => [...(item.actions ?? [])].find((a) => a.actionType === 'mwak') ?? null;

/** Held weapons the actor can use for a maneuver, main hand first. */
export function maneuverWeapons(actor, id) {
  const rule = maneuvers.get(id)?.weapon;
  if (!rule) return [];
  return heldItems(actor)
    .filter(({ item }) => item.type === 'weapon' && meleeAction(item))
    .filter(({ item }) => !rule.required || item.system.properties?.has(rule.property))
    .map(({ item }) => item);
}

/** The weapon a maneuver starts out with: last time's, else the main-hand one. Null is unarmed. */
export function defaultWeapon(actor, id) {
  const weapons = maneuverWeapons(actor, id);
  if (!weapons.length) return null;
  const last = actor.getFlag(MODULE_ID, CHOICE_FLAG)?.[id];
  if (last === '') return null;
  const main = heldItems(actor).filter(({ side }) => side !== 'off').map(({ item }) => item);
  return weapons.find((w) => w.id === last) ?? weapons.find((w) => main.includes(w)) ?? null;
}

export async function rememberWeapon(actor, id, weapon) {
  const value = weapon?.id ?? '';
  if (!actor.isOwner || actor.getFlag(MODULE_ID, CHOICE_FLAG)?.[id] === value) return;
  await actor.update({ [`flags.${MODULE_ID}.${CHOICE_FLAG}.${id}`]: value }, { render: false });
}

const union = (...lists) => [...new Set(lists.flatMap((list) => [...(list ?? [])]))];

/** The weapon's conditionals, down to the parts that change an attack roll unless damage is rolled too. */
function weaponConditionals(conditionals, damage) {
  const kept = {};
  for (const [key, conditional] of Object.entries(conditionals ?? {})) {
    const modifiers = Object.entries(conditional.modifiers ?? {}).filter(([, m]) => damage || m.target === 'attack');
    if (modifiers.length) kept[key] = { ...conditional, modifiers: Object.fromEntries(modifiers) };
  }
  return kept;
}

/** The maneuver's action, with what the weapon's own melee attack adds to it. */
function weaponAction(entry, base, attack, weapon) {
  const { bonus, property, damage } = entry.weapon;
  const action = { ...base };
  for (const key of ['range', 'enh', 'material', 'alignments']) if (attack[key]) action[key] = attack[key];

  const label = pf1.config.weaponProperties[property];
  const propertyBonus = bonus && weapon.system.properties?.has(property) ? `${bonus}[${game.i18n.localize(label)}]` : null;
  const bonuses = [base.attackBonus, attack.attackBonus, propertyBonus].filter((b) => b && b !== '0');
  if (bonuses.length) action.attackBonus = bonuses.join(' + ');

  if (damage) {
    const { attack: _ability, ...damageAbility } = attack.ability ?? {};
    action.ability = { ...damageAbility, ...base.ability };
    action.damage = {
      ...attack.damage,
      ...base.damage,
      parts: [...(attack.damage?.parts ?? []), ...(base.damage?.parts ?? [])],
    };
    for (const key of ['held', 'nonlethal', 'powerAttack']) if (attack[key] !== undefined) action[key] = attack[key];
  }

  action.conditionals = { ...weaponConditionals(attack.conditionals, damage), ...base.conditionals };
  return action;
}

/**
 * The item that rolls a maneuver with a weapon.
 *
 * @param {ItemPF} item   The maneuver's own item, real or temporary.
 * @param {string} id     The maneuver.
 * @param {ItemPF} weapon A weapon the maneuver can use.
 * @returns {ItemPF}
 */
export function withWeapon(item, id, weapon) {
  const entry = maneuvers.get(id);
  const attack = meleeAction(weapon);
  if (!entry?.weapon || !attack) return item;

  const data = weapon.toObject();
  const own = item.toObject().system;
  const [base] = Object.values(own.actions ?? {});
  data.system.actions = [weaponAction(entry, base, attack.toObject(), weapon)];
  // The maneuver's rules text belongs on the card; both fields, as an unidentified weapon shows the second.
  const text = own.description?.value ?? '';
  data.system.description = { ...data.system.description, value: text, unidentified: text };
  data.system.baseTypes = union(data.system.baseTypes, own.baseTypes);
  data.system.weaponGroups = union(data.system.weaponGroups, own.weaponGroups);

  const copy = new Item.implementation(data, { parent: weapon.actor });
  // PF1 finishes preparing an actor's items with the actor, which never sees this one.
  copy._prepareTemporary();
  return copy;
}

/** An action's attack modifier as the combat tab shows it. */
export function attackModifier(action) {
  const [first] = action.getAttacks({ full: false, resolve: true, bonuses: true, conditionals: true });
  return Number(first?.bonus) || 0;
}
