// The maneuver picker shown when the CMB box is clicked.
//
// Each registry entry is asked for the rows it contributes in the actor's current state,
// so a maneuver registered with `resolveOptions` can offer a different set.

import { maneuvers } from './registry.mjs';
import { getManeuverCMB } from './changes.mjs';
import {
  findManeuverItem,
  getCustomManeuvers,
  getManeuverId,
  getOrSynthesize,
  materialize,
  syncActorTraits,
} from './item.mjs';
import { setting } from './settings.mjs';
import { attackModifier, defaultWeapon, maneuverWeapons } from './weapons.mjs';

const esc = (s) => foundry.utils.escapeHTML(String(s ?? ''));

/** Window id suffix. Unlinked tokens share an actor id, not a uuid. */
const idOf = (actor) => actor.uuid.replaceAll('.', '-');

const fmt = (n) => (n >= 0 ? `+${n}` : `${n}`);

export class ManeuverPrompt extends foundry.applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = {
    classes: ['pf1cm', 'pf1cm-prompt'],
    tag: 'div',
    window: {
      title: 'PF1CM.Prompt.Title',
      icon: 'fa-solid fa-hand-fist',
      resizable: true,
      minimizable: false,
    },
    position: { width: 400, height: 'auto' },
  };

  #actor;
  #token;
  #resolve;
  #settled = false;
  #filter = '';
  /** @type {Map<string, ItemPF|null>} maneuver id -> the weapon picked in its row */
  #weapons = new Map();

  constructor({ actor, token, resolve, ...options } = {}) {
    super(options);
    this.#actor = actor;
    this.#token = token;
    this.#resolve = resolve;
  }

  /**
   * Open the picker and resolve with the chosen option, or null if dismissed.
   *
   * @param {Actor} actor
   * @param {Token} [token]
   * @returns {Promise<import('./registry.mjs').ManeuverOption|null>}
   */
  static async open(actor, token) {
    return new Promise((resolve) => {
      new ManeuverPrompt({
        actor,
        token,
        resolve,
        id: `pf1cm-prompt-${idOf(actor)}`,
      }).render({ force: true });
    });
  }

  get title() {
    return game.i18n.format('PF1CM.Prompt.TitleFor', { name: this.#actor?.name ?? '' });
  }

  /** Generic first when enabled, then every row the registry contributes. */
  #rows() {
    const rows = [];

    if (setting('showGenericOption')) {
      rows.push({
        id: '',
        maneuver: null,
        label: game.i18n.localize('PF1CM.Generic'),
        img: 'icons/svg/combat.svg',
        hint: game.i18n.localize('PF1CM.GenericHint'),
        generic: true,
      });
    }

    for (const entry of maneuvers.all()) {
      for (const option of entry.getOptions(this.#actor, this.#token)) {
        rows.push({ ...option, generic: false });
      }
    }

    // Hand-made maneuvers and variants, rolled by item rather than by maneuver id.
    for (const item of getCustomManeuvers(this.#actor)) {
      rows.push({
        id: item.id,
        maneuver: null,
        itemId: item.id,
        bonusId: getManeuverId(item),
        label: item.name,
        img: item.img,
        generic: false,
      });
    }

    return rows.map((row) => ({
      ...row,
      ...this.#weaponOf(row),
      custom: !!row.itemId || !!(row.maneuver && findManeuverItem(this.#actor, row.maneuver)),
    }));
  }

  /** The row's modifier, with the weapons it can use and the one picked. */
  #weaponOf({ maneuver, bonusId }) {
    const actor = this.#actor;
    const weapons = maneuver ? maneuverWeapons(actor, maneuver) : [];
    if (weapons.length && !this.#weapons.has(maneuver)) this.#weapons.set(maneuver, defaultWeapon(actor, maneuver));
    const weapon = weapons.length ? this.#weapons.get(maneuver) : null;
    const mod = weapon
      ? attackModifier(getOrSynthesize(actor, maneuver, { weapon }).defaultAction)
      : getManeuverCMB(actor, maneuver ?? bonusId);
    return { weapons, weapon, mod };
  }

  #weaponSelect({ weapons, weapon }) {
    if (!weapons.length) return '';
    const option = (value, label, on) => `<option value="${esc(value)}"${on ? ' selected' : ''}>${esc(label)}</option>`;
    const options = [
      option('', game.i18n.localize('PF1CM.Prompt.Unarmed'), !weapon),
      ...weapons.map((w) => option(w.id, w.name, w === weapon)),
    ];
    const label = esc(game.i18n.localize('PF1CM.Prompt.With'));
    return `<select class="pf1cm-weapon" data-tooltip aria-label="${label}">${options.join('')}</select>`;
  }

  async _renderHTML() {
    const rows = this.#rows();
    const needle = this.#filter.trim().toLowerCase();
    const visible = needle ? rows.filter((r) => r.label.toLowerCase().includes(needle)) : rows;

    const list = visible
      .map(
        (row) => `
      <li class="pf1cm-row${row.generic ? ' pf1cm-generic' : ''}" data-option="${esc(row.id)}" data-maneuver="${esc(row.maneuver ?? '')}" data-item="${esc(row.itemId ?? '')}">
        <img class="pf1cm-icon" src="${esc(row.img)}" alt="">
        <span class="pf1cm-label">${esc(row.label)}${row.custom ? ' <i class="fa-solid fa-pen-to-square pf1cm-custom" data-tooltip="PF1CM.Prompt.Customized"></i>' : ''}</span>
        ${this.#weaponSelect(row)}
        <span class="pf1cm-mod">${esc(fmt(row.mod))}</span>
      </li>`
      )
      .join('');

    return `
      <input type="text" class="pf1cm-filter" placeholder="${esc(game.i18n.localize('PF1CM.Prompt.Filter'))}" value="${esc(this.#filter)}">
      <ul class="pf1cm-list">${list || `<li class="pf1cm-empty">${esc(game.i18n.localize('PF1CM.Prompt.NoMatch'))}</li>`}</ul>
    `;
  }

  _replaceHTML(result, content) {
    content.innerHTML = result;

    const filter = content.querySelector('.pf1cm-filter');
    filter?.addEventListener('input', (ev) => {
      this.#filter = ev.currentTarget.value;
      this.render();
    });
    // Re-rendering on every keystroke blurs the box; put the caret back.
    if (this.#filter) {
      filter?.focus();
      filter?.setSelectionRange(this.#filter.length, this.#filter.length);
    }

    for (const li of content.querySelectorAll('.pf1cm-row')) {
      li.addEventListener('click', () => this.#choose(li.dataset));
      const select = li.querySelector('.pf1cm-weapon');
      select?.addEventListener('click', (ev) => ev.stopPropagation());
      select?.addEventListener('change', () => {
        this.#weapons.set(li.dataset.maneuver, this.#actor.items.get(select.value) ?? null);
        this.render();
      });
    }
  }

  #choose({ option, maneuver, item }) {
    if (this.#settled) return;
    this.#settled = true;
    this.#resolve?.({
      id: option,
      maneuver: maneuver || null,
      itemId: item || null,
      // Undefined when the maneuver had no weapon to pick.
      weapon: this.#weapons.get(maneuver),
    });
    this.close();
  }

  async _preClose(options) {
    if (!this.#settled) {
      this.#settled = true;
      this.#resolve?.(null);
    }
    return super._preClose(options);
  }
}

/**
 * The maneuver manager, opened from the Combat Maneuvers section header.
 *
 * Lists every registered maneuver; editing one creates its item first when needed.
 */
export class ManeuverEditor extends foundry.applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = {
    classes: ['pf1cm', 'pf1cm-editor'],
    tag: 'div',
    window: {
      title: 'PF1CM.Editor.Title',
      icon: 'fa-solid fa-sliders',
      resizable: true,
      minimizable: false,
    },
    position: { width: 420, height: 'auto' },
  };

  #actor;

  constructor({ actor, ...options } = {}) {
    super(options);
    this.#actor = actor;
  }

  static async open(actor) {
    // Only this actor, and only items that already exist: nothing is written to an actor
    // nobody has touched.
    if (setting('autoSyncTraits') && actor?.isOwner) await syncActorTraits(actor);
    return new ManeuverEditor({ actor, id: `pf1cm-editor-${idOf(actor)}` }).render({ force: true });
  }

  get title() {
    return game.i18n.format('PF1CM.Editor.TitleFor', { name: this.#actor?.name ?? '' });
  }

  async _renderHTML() {
    const rows = maneuvers.all().map((entry) => {
      const item = findManeuverItem(this.#actor, entry.id);
      return `
      <li class="pf1cm-row" data-maneuver="${esc(entry.id)}">
        <img class="pf1cm-icon" src="${esc(entry.img)}" alt="">
        <span class="pf1cm-label">${esc(entry.label)}${item ? ' <i class="fa-solid fa-pen-to-square pf1cm-custom" data-tooltip="PF1CM.Prompt.Customized"></i>' : ''}</span>
        <a class="pf1cm-edit" data-tooltip="PF1CM.Editor.Edit">
          <i class="fa-solid fa-pen-to-square" inert></i>
        </a>
      </li>`;
    });

    return `
      <p class="pf1cm-hint">${esc(game.i18n.localize('PF1CM.Editor.Hint'))}</p>
      <ul class="pf1cm-list">${rows.join('')}</ul>
    `;
  }

  _replaceHTML(result, content) {
    content.innerHTML = result;

    for (const li of content.querySelectorAll('.pf1cm-row')) {
      const id = li.dataset.maneuver;

      li.querySelector('.pf1cm-edit')?.addEventListener('click', async () => {
        const item = await materialize(this.#actor, id);
        item?.sheet.render({ force: true });
        this.render();
      });
    }
  }
}
