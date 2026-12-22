// Moves the maneuver id stored by the Foundry v13 version of this module.
//
// It was an item flag, because PF1 v11 actions could not say which maneuver they are. PF1
// v12 has `maneuverType` on the action. Tags and icons from early versions are brought up
// to date in the same pass. Safe to run twice: a moved item has lost its flag.

import { MODULE_ID } from './config.mjs';
import { maneuvers } from './registry.mjs';

export const MIGRATED_SETTING = 'maneuver-types-migrated';

const OLD_FLAG = 'maneuver';

/** Weapon groups early versions wrote. */
const OLD_GROUPS = { deftManeuvers: 'Deft Maneuvers', powerfulManeuvers: 'Powerful Maneuvers' };

/** Images early versions wrote, before the module had its own. */
const OLD_IMAGES = new Set([
  'icons/svg/direction.svg',
  'icons/svg/blind.svg',
  'icons/svg/sword.svg',
  'icons/svg/thrust.svg',
  'icons/svg/upgrade.svg',
  'icons/svg/falling.svg',
  'systems/pf1/icons/conditions/grappled.svg',
  'systems/pf1/icons/actions/divert.svg',
  'systems/pf1/icons/actions/hand.svg',
  'systems/pf1/icons/actions/battle-gear.svg',
]);

const isOldImage = (img) => OLD_IMAGES.has(img) || String(img).startsWith('systems/pf1/icons/combat-maneuvers/');

/** One item's update, or null when it carries no old flag. */
function itemUpdate(item) {
  const id = item._source.flags?.[MODULE_ID]?.[OLD_FLAG];
  if (!id) return null;
  const { system, img } = item._source;
  const update = { _id: item.id, [`flags.${MODULE_ID}`]: _del };

  for (const [actionId, action] of Object.entries(system.actions ?? {})) {
    if (!pf1.config.maneuverActionTypes.has(action.actionType) || action.maneuverType) continue;
    update[`system.actions.${actionId}.maneuverType`] = id;
  }

  const entry = maneuvers.get(id);
  const baseTypes = [...(system.baseTypes ?? [])];
  if (baseTypes.includes(`cm_${id}`)) {
    update['system.baseTypes'] = [
      ...new Set(baseTypes.map((t) => (t === `cm_${id}` ? entry?.baseType : t)).filter(Boolean)),
    ];
  }
  const groups = [...(system.weaponGroups ?? [])];
  if (groups.some((g) => g in OLD_GROUPS)) {
    update['system.weaponGroups'] = [...new Set(groups.map((g) => OLD_GROUPS[g] ?? g))];
  }
  if (entry && isOldImage(img)) update.img = entry.img;
  return update;
}

/**
 * Move stored maneuver ids in the world, and optionally in unlocked compendiums.
 *
 * @param {object} [options]
 * @param {boolean} [options.dryRun=true] - Only report what would change.
 * @param {boolean} [options.packs=false] - Include every unlocked Item and Actor compendium.
 * @returns {Promise<object[]>} One row per changed document.
 */
export async function migrateManeuvers({ dryRun = true, packs = false } = {}) {
  if (!game.user.isGM) return [];
  const rows = [];

  const run = async (label, items, commit) => {
    const updates = [...items].map(itemUpdate).filter(Boolean);
    if (!updates.length) return;
    if (!dryRun) await commit(updates);
    rows.push({ document: label, items: updates.length });
  };
  const onActor = (label, actor, items = actor.items) =>
    run(label, items, (updates) => actor.updateEmbeddedDocuments('Item', updates));

  await run('World items', game.items, (updates) => Item.implementation.updateDocuments(updates));
  for (const actor of game.actors) await onActor(`Actor: ${actor.name}`, actor);
  for (const scene of game.scenes) {
    for (const token of scene.tokens) {
      if (token.actorLink || !token.actor) continue;
      // Only the items the token stores itself; the rest are the world actor's.
      const own = new Set((token.delta?._source.items ?? []).map((i) => i._id));
      await onActor(`Token: ${token.name} (${scene.name})`, token.actor, token.actor.items.filter((i) => own.has(i.id)));
    }
  }

  if (packs) {
    for (const pack of game.packs) {
      if (pack.locked || !['Item', 'Actor'].includes(pack.documentName)) continue;
      const docs = await pack.getDocuments();
      if (pack.documentName === 'Item') {
        await run(`Compendium: ${pack.collection}`, docs, (updates) =>
          Item.implementation.updateDocuments(updates, { pack: pack.collection })
        );
      } else {
        for (const actor of docs) await onActor(`Compendium: ${pack.collection} / ${actor.name}`, actor);
      }
    }
  }

  if (rows.length) console.table(rows);
  return rows;
}

/** Migrate this world the first time the active GM loads it, after PF1's own migration. */
export async function migrateWorldOnce() {
  if (!game.users.activeGM?.isSelf || game.settings.get(MODULE_ID, MIGRATED_SETTING)) return;
  if (pf1.migrations.check().need) {
    await new Promise((resolve) => {
      const id = Hooks.on('pf1.migration.finished', ({ scope } = {}) => {
        if (scope !== 'world') return;
        Hooks.off('pf1.migration.finished', id);
        resolve();
      });
    });
  }
  const rows = await migrateManeuvers({ dryRun: false });
  await game.settings.set(MODULE_ID, MIGRATED_SETTING, true);
  if (rows.length) console.log(`[pf1-combat-maneuvers] Moved maneuver ids in ${rows.length} documents.`);
}
