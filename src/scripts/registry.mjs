// The maneuver registry: a view over PF1's own `pf1.registry.actions.maneuver`.
//
// PF1 owns each maneuver's name, activation, and journal. This file keeps a side table
// with what PF1 has no field for: tags, item text, icons, and the prompt callbacks. A
// maneuver another module registers straight with PF1 shows up here with default extras.

import { MANEUVER_TEXT } from './maneuver-text.mjs';

// Dark-backed icons: PF1's are white on transparency and disappear on a light sheet.
// The border is tinted by weapon group. PF1's own entries keep their image.
const ICONS = 'modules/pf1-combat-maneuvers/src/assets/icons';

const icon = (name) => `${ICONS}/${name}.svg`;

/** Weapon groups the shipped maneuvers are sorted into, for group-wide bonuses. */
export const GROUP_POWERFUL = 'Powerful Maneuvers';
export const GROUP_DEFT = 'Deft Maneuvers';

/**
 * Default weapon base type for a maneuver: its name, plainly written.
 *
 * Derived from the id, not the localized label: these tags are stored on the item and
 * matched by exact string, so they must be the same in every language.
 */
export function titleize(id) {
  return String(id)
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Extras for PF1's ten maneuvers. Grapple is in neither group on purpose.
 *
 * `weapon`: the maneuver can be made with a held melee weapon. `property` is the weapon
 * property that matters to it, `required` when only weapons with it will do, `bonus` what it
 * adds. `damage` rolls the weapon's damage too.
 */
const DEFAULTS = {
  bullRush: { img: icon('bull-rush'), weaponGroups: [GROUP_POWERFUL] },
  dirtyTrick: { img: icon('dirty-trick'), weaponGroups: [GROUP_DEFT] },
  disarm: { img: icon('disarm'), weaponGroups: [GROUP_DEFT], weapon: { property: 'dis', bonus: 2 } },
  drag: { img: icon('drag'), weaponGroups: [GROUP_POWERFUL] },
  grapple: { img: icon('grapple'), weaponGroups: [] },
  overrun: { img: icon('overrun'), weaponGroups: [GROUP_POWERFUL] },
  reposition: { img: icon('reposition'), weaponGroups: [GROUP_DEFT] },
  steal: { img: icon('steal'), weaponGroups: [GROUP_DEFT] },
  sunder: { img: icon('sunder'), weaponGroups: [GROUP_POWERFUL], weapon: { property: 'snd', bonus: 2, damage: true } },
  trip: { img: icon('trip'), weaponGroups: [GROUP_DEFT], weapon: { property: 'trp', required: true } },
};

// A maneuver id becomes a key under system.attributes.cmb, so it must not collide
// with PF1's own fields there.
const RESERVED_IDS = ['total', 'value', 'bonus'];

const native = () => pf1.registry.actions.maneuver;

/** One row the prompt can offer. */
export class ManeuverOption {
  constructor({ id, maneuver, label, img, hint }) {
    this.id = id;
    this.maneuver = maneuver;
    this.label = label;
    this.img = img;
    this.hint = hint ?? '';
  }
}

/** One maneuver: PF1's registry entry plus this module's extras. */
export class ManeuverEntry {
  /** @type {pf1.registry.CombatManeuver} */
  #native;

  constructor(entry, extras = {}) {
    this.#native = entry;
    this.id = entry.id;
    this.namespace = entry.namespace;
    this.journal = entry.journal ?? null;
    this.activation = foundry.utils.deepClone(entry.activation ?? { type: 'standard' });
    this.img = extras.img ?? entry.img ?? 'icons/svg/sword.svg';
    this.actionType = extras.actionType ?? 'mcman';
    this.ability = extras.ability ?? null;
    this.baseType = extras.baseType ?? titleize(entry.id);
    this.weaponGroups = [...(extras.weaponGroups ?? [])];
    this.weapon = extras.weapon ?? null;
    this.description = extras.description ?? '';
    this.notes = {
      effect: [...(extras.notes?.effect ?? [])],
      footer: [...(extras.notes?.footer ?? [])],
    };
    this.resolveOptions = extras.resolveOptions ?? null;
    this.onUse = extras.onUse ?? null;
  }

  /** Read live: PF1 translates its entries after `init`. */
  get name() {
    return this.#native.name;
  }

  get label() {
    return this.name;
  }

  /**
   * Rows this maneuver contributes to the prompt in the actor's current state.
   *
   * One row, the maneuver itself, unless it was registered with `resolveOptions`.
   *
   * @param {Actor} actor
   * @param {Token} [token]
   * @returns {ManeuverOption[]}
   */
  getOptions(actor, token) {
    if (this.resolveOptions) {
      try {
        const rows = this.resolveOptions(actor, token) ?? [];
        if (rows.length) return rows.map((r) => new ManeuverOption({ maneuver: this.id, ...r }));
      } catch (err) {
        console.error(`[pf1-combat-maneuvers] resolveOptions failed for "${this.id}"`, err);
      }
    }
    return [new ManeuverOption({ id: this.id, maneuver: this.id, label: this.label, img: this.img })];
  }
}

class ManeuverRegistry {
  /** @type {Map<string, object>} id -> extras */
  #extras = new Map();
  /** @type {Map<string, ManeuverEntry>} id -> built view */
  #views = new Map();

  /** Set the extras of a maneuver PF1 already has. */
  extend(id, extras = {}) {
    this.#extras.set(id, { ...this.#extras.get(id), ...extras });
    this.#views.delete(id);
  }

  /**
   * Register a maneuver, with PF1 as well when PF1 does not have it yet.
   *
   * @param {string} namespace - Registering module id, for traceability.
   * @param {string} id - Maneuver id. Reuse PF1's id where one exists.
   * @param {object} data - PF1's `name`, `img`, `journal`, `activation`, plus the extras
   *   read by ManeuverEntry.
   */
  register(namespace, id, data = {}) {
    if (!namespace) throw new Error('A namespace is required to register a maneuver.');
    if (!id) throw new Error('A maneuver id is required.');
    if (RESERVED_IDS.includes(id)) {
      console.error(`[pf1-combat-maneuvers] "${id}" is a reserved maneuver id; ignoring "${namespace}".`);
      return null;
    }
    if (native().has(id)) {
      console.error(`[pf1-combat-maneuvers] Maneuver "${id}" is already registered; ignoring "${namespace}".`);
      return this.get(id);
    }
    const { name = titleize(id), img, journal, activation = { type: 'standard' }, ...extras } = data;
    native().register(namespace, id, {
      name,
      activation,
      ...(img ? { img } : {}),
      ...(journal ? { journal } : {}),
    });
    // PF1 translates its registries once, at i18nInit; a later entry needs its own pass.
    if (game.i18n?.has?.(name)) native().get(id).localize();
    this.extend(id, extras);
    return this.get(id);
  }

  unregister(namespace, id) {
    const entry = native().get(id);
    if (!entry) return false;
    if (entry.namespace !== namespace) {
      console.error(`[pf1-combat-maneuvers] "${namespace}" cannot unregister "${id}" owned by "${entry.namespace}".`);
      return false;
    }
    native().unregister(namespace, id);
    this.#extras.delete(id);
    this.#views.delete(id);
    return true;
  }

  get(id) {
    const entry = native().get(id);
    if (!entry) return null;
    let view = this.#views.get(id);
    if (!view) this.#views.set(id, (view = new ManeuverEntry(entry, this.#extras.get(id))));
    return view;
  }

  has(id) {
    return native().has(id);
  }

  get size() {
    return native().size;
  }

  get ids() {
    return [...native().keys()];
  }

  /** Entries in display order. */
  all({ sort = true } = {}) {
    const list = this.ids.map((id) => this.get(id));
    if (!sort) return list;
    return list.sort((a, b) => pf1.utils.i18n.sortCollator.compare(a.label, b.label));
  }

  forEach(fn) {
    this.all().forEach(fn);
  }

  [Symbol.iterator]() {
    return this.all({ sort: false })[Symbol.iterator]();
  }
}

export const maneuvers = new ManeuverRegistry();

/** Add this module's extras to PF1's ten maneuvers. Called at `init`. */
export function registerDefaults() {
  for (const [id, data] of Object.entries(DEFAULTS)) maneuvers.extend(id, { ...MANEUVER_TEXT[id], ...data });
}
