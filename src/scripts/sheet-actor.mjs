// The CMB roll, and the Combat Maneuvers section header.

import { MODULE_ID, SECTION_ID } from './config.mjs';
import { maneuvers } from './registry.mjs';
import { getOrSynthesize } from './item.mjs';
import { ManeuverPrompt, ManeuverEditor } from './prompt.mjs';
import { setting } from './settings.mjs';
import { rememberWeapon } from './weapons.mjs';

/**
 * Ask which maneuver before a CMB roll that does not name one.
 *
 * ActorPF#rollAttack is what the sheet's CMB boxes and hotbar macros call. PF1 has no
 * hook before it builds its item, so this is a wrapper.
 *
 * @this {ActorPF}
 */
async function rollAttack(wrapped, options = {}, ...rest) {
  if (options.maneuver !== true || !this.isOwner || this.system.config?.noManeuvers || !setting('promptOnCmbClick')) {
    return wrapped(options, ...rest);
  }

  const { maneuver: _any, ranged: _ranged, ability: _ability, ...useOptions } = options;
  const choice = await ManeuverPrompt.open(this, useOptions.token ?? null);
  if (!choice) return;

  // A hand-made maneuver rolls its own item; it has no registry entry behind it.
  if (choice.itemId) return this.items.get(choice.itemId)?.use(useOptions);

  // An id PF1 does not know gives a single maneuver action with no maneuver type:
  // no cmb.<id> bonuses, and plain CMD on the card.
  if (!choice.maneuver) return wrapped({ ...options, maneuver: 'generic' }, ...rest);

  const item = getOrSynthesize(this, choice.maneuver, { weapon: choice.weapon });
  if (!item) return;
  if (choice.weapon !== undefined) await rememberWeapon(this, choice.maneuver, choice.weapon);

  const result = await item.use(useOptions);

  const entry = maneuvers.get(choice.maneuver);
  if (entry?.onUse) {
    try {
      await entry.onUse(result, choice);
    } catch (err) {
      console.error(`[pf1-combat-maneuvers] onUse failed for "${choice.maneuver}"`, err);
    }
  }

  return result;
}

/** Add the maneuver manager to the section header. PF1 draws its controls in Edit mode only. */
function onRenderActorSheet(app, html) {
  const actor = app.actor;
  if (!actor || actor.system?.config?.noManeuvers) return;

  const controls = html.querySelector(
    `ol.item-list[data-list="${SECTION_ID}"] > .item-list-header > .item-controls`
  );
  if (!controls || controls.querySelector('.pf1cm-manage')) return;

  const control = document.createElement('a');
  control.className = 'item-control pf1cm-manage';
  control.dataset.tooltip = 'PF1CM.Editor.Open';
  control.innerHTML = '<i class="fa-solid fa-list-check" inert></i>';
  control.addEventListener('click', (event) => {
    event.preventDefault();
    ManeuverEditor.open(actor);
  });
  controls.append(control);
}

export function registerActorSheet() {
  Hooks.on('renderActorSheetPF', onRenderActorSheet);

  if (!game.modules.get('lib-wrapper')?.active) {
    console.error('[pf1-combat-maneuvers] libWrapper is not active. Clicking CMB opens no maneuver prompt.');
    Hooks.once('ready', () =>
      ui.notifications.error(game.i18n.localize('PF1CM.Warning.NoLibWrapper'), { permanent: true })
    );
    return;
  }
  libWrapper.register(MODULE_ID, 'pf1.documents.ActorPF.prototype.rollAttack', rollAttack, 'MIXED');
}
