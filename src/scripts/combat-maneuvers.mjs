// Entry point: the maneuver registry, the config writes, the hooks, and the public API.

import { MODULE_ID, registerEarlyConfig, registerChangeTargets } from './config.mjs';
import { defineGroupedPicker } from '../common/picker/grouped-picker.mjs';
import { maneuvers, registerDefaults, ManeuverOption } from './registry.mjs';
import { registerChanges, getManeuverCMB, getManeuverCMD, getManeuverNotes } from './changes.mjs';
import {
  getManeuverId,
  getManeuvers,
  findManeuverItem,
  isManeuverItem,
  materialize,
  synthesize,
  getOrSynthesize,
  syncTraits,
  syncActorTraits,
} from './item.mjs';
import { defaultWeapon, maneuverWeapons } from './weapons.mjs';
import { registerActorSheet } from './sheet-actor.mjs';
import { registerChat } from './chat.mjs';
import { migrateManeuvers, migrateWorldOnce } from './migrate.mjs';
import { registerSettings, setting } from './settings.mjs';
import { ManeuverPrompt, ManeuverEditor } from './prompt.mjs';

const api = {
  registry: maneuvers,
  ManeuverOption,

  // Identity and items
  getManeuverId,
  getManeuvers,
  findManeuverItem,
  materialize,
  synthesize,
  getOrSynthesize,
  syncTraits,
  syncActorTraits,
  maneuverWeapons,
  defaultWeapon,

  // Numbers
  getManeuverCMB,
  getManeuverCMD,
  getManeuverNotes,

  // UI
  prompt: (actor, token) => ManeuverPrompt.open(actor, token),
  editor: (actor) => ManeuverEditor.open(actor),

  migrate: migrateManeuvers,
  setting,
  MODULE_ID,
};

// PF1's registries exist by now: the system's own `init` runs first.
Hooks.once('init', () => {
  game.pf1CombatManeuvers = api;
  registerDefaults();
  registerSettings();
  registerEarlyConfig();
  defineGroupedPicker();
  registerChanges();
  registerActorSheet();
  registerChat();

  // Independent of module load order, unlike registering in another module's `init`.
  Hooks.callAll('pf1CombatManeuvers.register', maneuvers);
});

// Change targets contain maneuver names, which are translated by now.
Hooks.once('setup', () => registerChangeTargets());

Hooks.once('ready', () => {
  Hooks.callAll('pf1CombatManeuvers.ready', api);
  migrateWorldOnce().catch((err) => console.error('[pf1-combat-maneuvers] Migration failed', err));
});

/** Keep a maneuver item's roll-bonuses tags in step with its registry entry. */
function syncAfterChange(item, userId) {
  if (userId !== game.user.id || !item.actor || !setting('autoSyncTraits') || !isManeuverItem(item)) return;
  syncTraits(item);
}

Hooks.on('createItem', (item, _options, userId) => syncAfterChange(item, userId));

// Picking the maneuver type on a hand-made item's action gives it that maneuver's tags.
Hooks.on('updateItem', (item, changed, _options, userId) => {
  if (changed.system?.actions) syncAfterChange(item, userId);
});
