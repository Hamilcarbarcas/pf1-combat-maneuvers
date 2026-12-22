// Attack card: show the defense that actually applies, and what the result allows.
//
// PF1's target row shows CMD instead of AC for a maneuver, but always the generic CMD.
// The message is stamped with the maneuver when it is made, and the row's numbers are
// rewritten per target when it is drawn.

import { MODULE_ID, CARD_FLAG } from './config.mjs';
import { maneuvers } from './registry.mjs';
import { getManeuverId } from './item.mjs';
import { getManeuverCMD } from './changes.mjs';
import { WEAPON_FLAG, registerOutcomes, renderOutcomes } from './outcomes.mjs';

/** Stamp the maneuver onto the outgoing message. A throwaway item cannot be looked up later. */
function onConfigureMessage(actionUse) {
  const id = getManeuverId(actionUse.item, actionUse.action);
  if (!id) return;
  const { item, shared } = actionUse;
  foundry.utils.setProperty(shared.messageData, `flags.${MODULE_ID}.${CARD_FLAG}`, id);
  if (item.type === 'weapon' && item.id) {
    foundry.utils.setProperty(shared.messageData, `flags.${MODULE_ID}.${WEAPON_FLAG}`, item.id);
  }
}

function onRenderMessage(message, html) {
  const id = message?.getFlag?.(MODULE_ID, CARD_FLAG);
  const maneuver = id ? maneuvers.get(id)?.label : null;
  if (!maneuver) return;

  for (const target of html.querySelectorAll('.attack-targets .target')) {
    // Other modules rewrite these rows; skip anything without the expected markup.
    const block = target.querySelector('.cmd');
    if (!block || !target.dataset.uuid) continue;

    const actor = fromUuidSync(target.dataset.uuid)?.actor;
    if (!actor) continue;

    const { total, ffTotal } = getManeuverCMD(actor, id);
    const show = (cell, value, key) => {
      if (!cell) return;
      cell.dataset.tooltip = game.i18n.format(key, { maneuver });
      const text = cell.querySelector('.value');
      if (text) text.textContent = String(value);
    };
    show(block.querySelector('.normal'), total, 'PF1CM.Target.CMD');
    show(block.querySelector('.flatFooted'), ffTotal, 'PF1CM.Target.FFCMD');
    block.classList.add('pf1cm-cmd');
  }

  renderOutcomes(message, html);
}

export function registerChat() {
  registerOutcomes();
  Hooks.on('pf1.action.message.configure', onConfigureMessage);
  Hooks.on('renderChatMessageHTML', onRenderMessage);
}
