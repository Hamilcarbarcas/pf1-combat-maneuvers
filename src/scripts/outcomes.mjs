// Buttons on the card for what a maneuver's result lets someone do: drop the weapon, fall
// prone, disarm the target. Nothing happens until one is clicked.
//
// The margin is the roll against the CMD the card shows, so buttons need exactly one target.
// Only the attacker's owners and the GM see them.

import { MODULE_ID, CARD_FLAG } from './config.mjs';
import { getManeuverCMD } from './changes.mjs';
import { heldItems, itemParts, wholeItem } from './weapons.mjs';

/** Message flag: id of the weapon used. */
export const WEAPON_FLAG = 'weapon';
/** Message flag: attack index -> what was done. */
const DONE_FLAG = 'outcomes';
const QUERY = `${MODULE_ID}.gm`;

const t = (key, data) => game.i18n.format(`PF1CM.Outcome.${key}`, data);
const esc = (s) => foundry.utils.escapeHTML(String(s ?? ''));
const isHeld = (item) => itemParts(item).some((part) => part.system.equipped === true);

/* ---------------------------------------------------------------- */
/*  Item changes                                                    */
/* ---------------------------------------------------------------- */

const GM_HANDLERS = {
  /** Take items out of an actor's hands. They stay in its inventory. */
  async unequip({ actor, ids }) {
    const owner = await fromUuid(actor);
    const parts = ids.map((id) => owner.items.get(id)).filter(Boolean).flatMap(itemParts);
    const updates = parts.filter((p) => p.system.equipped).map((p) => ({ _id: p.id, 'system.equipped': false }));
    await owner.updateEmbeddedDocuments('Item', updates);
    return true;
  },

  /** Move items, with their linked children, to another actor. One of a stack moves alone. */
  async moveItems({ from, to, ids }) {
    const source = await fromUuid(from);
    const target = await fromUuid(to);
    const roots = ids.map((id) => source.items.get(id)).filter(Boolean);
    await target.createEmbeddedDocuments('Item', movedData(source, roots), { keepId: true, _pf1NoSupplements: true });

    const stacks = roots.filter((i) => i.system.quantity > 1);
    if (stacks.length) {
      const updates = stacks.map((i) => ({
        _id: i.id,
        'system.quantity': i.system.quantity - 1,
        'system.equipped': false,
      }));
      await source.updateEmbeddedDocuments('Item', updates);
    }
    const gone = roots.filter((i) => !stacks.includes(i)).map((i) => i.id);
    if (gone.length) await source.deleteEmbeddedDocuments('Item', gone);
    return true;
  },
};

const childIds = (item) => (item.system.links?.children ?? []).map((link) => String(link.uuid ?? '').split('.').at(-1));

/** Creation data under new ids: two creatures from one prototype carry the same item ids. */
export function movedData(source, roots) {
  const items = new Map();
  const collect = (item) => {
    if (!item || items.has(item.id)) return;
    items.set(item.id, item);
    for (const id of childIds(item)) collect(source.items.get(id));
  };
  roots.forEach(collect);

  const newIds = new Map([...items.keys()].map((id) => [id, foundry.utils.randomID()]));
  return [...items.values()].map((item) => {
    const data = item.toObject();
    data._id = newIds.get(item.id);
    if (item.isPhysical) data.system.equipped = false;
    if (roots.includes(item) && data.system.quantity > 1) data.system.quantity = 1;
    delete data.flags?.pf1?.container;
    for (const link of data.system.links?.children ?? []) {
      const id = newIds.get(String(link.uuid ?? '').split('.').at(-1));
      if (id) link.uuid = `.Item.${id}`;
    }
    return data;
  });
}

/** Run a handler here when this user may, else on the active GM's client. */
async function asOwner(fn, args, ...actors) {
  if (actors.every((a) => a.isOwner)) return GM_HANDLERS[fn](args);
  const gm = game.users.activeGM;
  if (!gm) {
    ui.notifications.warn(t('NoGM'));
    return false;
  }
  return gm.query(QUERY, { fn, args });
}

/* ---------------------------------------------------------------- */
/*  Outcomes                                                        */
/* ---------------------------------------------------------------- */

/**
 * What an attack's result allows.
 *
 * @param {string} id     The maneuver.
 * @param {object} roll   The attack roll.
 * @param {number} cmd    The target's CMD against it.
 * @returns {{drop?: boolean, prone?: boolean, disarm?: number}} `disarm`: how many items.
 */
export function outcomesOf(id, roll, cmd) {
  const margin = roll.total - cmd;
  const success = roll.isNat20 || (!roll.isNat1 && margin >= 0);
  const failedBadly = !success && margin <= -10;
  if (id === 'disarm') return success ? { disarm: margin >= 10 ? 2 : 1 } : { drop: failedBadly };
  if (id === 'trip') return { drop: failedBadly, prone: failedBadly };
  return {};
}

/** Ask which held items a disarm takes. Null when dismissed. */
async function chooseItems(items, max, unarmed) {
  const rows = items
    .map(
      (item, i) => `
      <label class="pf1cm-pick">
        <input type="checkbox" name="item" value="${esc(item.id)}"${i < max ? ' checked' : ''}>
        <img src="${esc(item.img)}" alt=""> ${esc(item.name)}
      </label>`
    )
    .join('');
  const take = unarmed
    ? `<label class="pf1cm-pick pf1cm-take"><input type="checkbox" name="take" checked> ${esc(t('Take'))}</label>`
    : '';

  return foundry.applications.api.DialogV2.wait({
    window: { title: t('Disarm'), icon: 'fa-solid fa-hand' },
    classes: ['pf1cm', 'pf1cm-disarm'],
    content: `<p class="pf1cm-hint">${esc(t(max > 1 ? 'PickTwo' : 'PickOne'))}</p>${rows}${take}`,
    buttons: [
      {
        action: 'ok',
        label: t('Disarm'),
        default: true,
        callback: (_event, button) => ({
          ids: [...button.form.querySelectorAll('[name="item"]:checked')].map((box) => box.value),
          take: !!button.form.elements.take?.checked,
        }),
      },
    ],
    // Ticking one more than allowed unticks another.
    render: (_event, dialog) => {
      dialog.element.addEventListener('change', ({ target }) => {
        if (target.name !== 'item' || !target.checked) return;
        const others = [...dialog.element.querySelectorAll('[name="item"]:checked')].filter((box) => box !== target);
        others.slice(0, Math.max(0, others.length + 1 - max)).forEach((box) => (box.checked = false));
      });
    },
    rejectClose: false,
  });
}

/** Names as a player sees them: the line is stored on the card for everyone. */
const names = (items) => items.map((i) => i.getName(true)).join(', ');

async function drop({ actor, weapon }) {
  const done = await asOwner('unequip', { actor: actor.uuid, ids: [weapon.id] }, actor);
  return done && { key: 'Dropped', items: names([weapon]) };
}

async function fallProne({ actor }) {
  await actor.setCondition('prone', true);
  return { key: 'Prone' };
}

async function disarm({ actor, target, weapon, count }) {
  const held = [...new Set(heldItems(target).map(({ item }) => wholeItem(item)))];
  if (!held.length) {
    ui.notifications.info(t('NothingHeld'));
    return null;
  }
  const choice = await chooseItems(held, count, !weapon);
  if (!choice?.ids.length) return null;

  const { ids, take } = choice;
  const items = names(ids.map((id) => target.items.get(id)));
  const done = take
    ? await asOwner('moveItems', { from: target.uuid, to: actor.uuid, ids }, target, actor)
    : await asOwner('unequip', { actor: target.uuid, ids }, target);
  return done && { key: take ? 'Taken' : 'Dropped', items };
}

/* ---------------------------------------------------------------- */
/*  Card                                                            */
/* ---------------------------------------------------------------- */

function buttonsFor(context, result) {
  const { weapon } = context;
  const buttons = [];
  if (result.prone) buttons.push({ icon: 'fa-person-falling', label: t('FallProne'), run: fallProne });
  if (result.drop && weapon && isHeld(weapon)) {
    buttons.push({ icon: 'fa-hand', label: t(result.prone ? 'DropInstead' : 'Drop', { item: weapon.name }), run: drop });
  }
  if (result.disarm) buttons.push({ icon: 'fa-hand', label: t('Disarm'), run: disarm });
  return buttons;
}

/** Add the outcome buttons to a maneuver's card. */
export function renderOutcomes(message, html) {
  const id = message.getFlag(MODULE_ID, CARD_FLAG);
  if (id !== 'disarm' && id !== 'trip') return;

  const done = message.getFlag(MODULE_ID, DONE_FLAG) ?? {};
  const actor = ChatMessage.implementation.getSpeakerActor(message.speaker);
  const targets = message.system.targets ?? [];
  const target = targets.length === 1 ? fromUuidSync(targets[0])?.actor : null;
  const used = actor?.items.get(message.getFlag(MODULE_ID, WEAPON_FLAG));
  const weapon = used ? wholeItem(used) : null;

  for (const row of html.querySelectorAll('.chat-attack[data-index]')) {
    const index = row.dataset.index;
    const box = document.createElement('div');
    box.className = 'pf1cm-outcomes';

    if (done[index]) {
      box.innerHTML = `<p>${esc(t(done[index].key, done[index]))}</p>`;
      row.append(box);
      continue;
    }

    const roll = message.systemRolls?.attacks?.[index]?.attack;
    if (!roll || !target || !actor?.isOwner) continue;
    const result = outcomesOf(id, roll, getManeuverCMD(target, id).total);
    const context = { actor, target, weapon, count: result.disarm };
    for (const { icon, label, run } of buttonsFor(context, result)) {
      const button = document.createElement('button');
      button.type = 'button';
      button.innerHTML = `<i class="fa-solid ${icon}" inert></i> ${esc(label)}`;
      button.addEventListener('click', () => onClick(message, index, box, () => run(context)));
      box.append(button);
    }
    if (box.childElementCount) row.append(box);
  }
}

async function onClick(message, index, box, run) {
  const buttons = [...box.querySelectorAll('button')];
  buttons.forEach((b) => (b.disabled = true));
  try {
    const result = await run();
    if (!result) {
      buttons.forEach((b) => (b.disabled = false));
      return;
    }
    box.innerHTML = `<p>${esc(t(result.key, result))}</p>`;
    if (message.isOwner) await message.update({ [`flags.${MODULE_ID}.${DONE_FLAG}.${index}`]: result });
  } catch (err) {
    buttons.forEach((b) => (b.disabled = false));
    console.error(`[${MODULE_ID}] Outcome button failed`, err);
    ui.notifications.error(t('Failed'));
  }
}

/** The channel for changing an actor the user doesn't own. Runs at `init`. */
export function registerOutcomes() {
  CONFIG.queries[QUERY] = ({ fn, args } = {}) => (game.user.isGM ? (GM_HANDLERS[fn]?.(args) ?? null) : null);
}
