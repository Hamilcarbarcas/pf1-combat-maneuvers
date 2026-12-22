// Maneuvers made with a weapon: which held weapons qualify, the item that rolls them, what a
// result allows, and items moved by an unarmed disarm.
//
//     node tools/tests/weapons.test.mjs

import assert from 'node:assert/strict';

const clone = (o) => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));
const setProperty = (o, path, value) => {
  const keys = path.split('.');
  const last = keys.pop();
  keys.reduce((node, key) => (node[key] ??= {}), o)[last] = value;
};
let ids = 0;
globalThis.foundry = { utils: { deepClone: clone, setProperty, randomID: () => `new${++ids}`, escapeHTML: (s) => s } };
globalThis.game = {
  i18n: { localize: (s) => s, format: (s) => s },
  modules: new Map(),
  user: { isGM: true },
};
globalThis.CONFIG = { queries: {} };

/* -- just enough PF1 ------------------------------------------------------------------------ */
class Collection extends Map {
  *[Symbol.iterator]() { yield* this.values(); }
}
class Action {
  constructor(data) { Object.assign(this, clone(data)); this.source = clone(data); }
  toObject() { return clone(this.source); }
}
class Item {
  constructor(data, { parent } = {}) {
    this.source = clone(data);
    this.actor = parent ?? null;
    const { _id, ...rest } = clone(data);
    Object.assign(this, rest, { id: _id ?? null });
    const actions = Object.values(this.system.actions ?? {});
    this.actions = new Collection(actions.map((a, i) => [i, new Action(a)]));
    this.system.properties = new Set(this.system.properties);
    this.isPhysical = data.type === 'weapon';
  }
  get defaultAction() { return this.actions.get(0); }
  toObject() { return clone(this.source); }
  getName() { return this.name; }
  _prepareTemporary() { this.prepared = true; }
}
Item.implementation = Item;
globalThis.Item = Item;
const names = { disarm: 'Disarm', trip: 'Trip', sunder: 'Sunder', grapple: 'Grapple' };
globalThis.pf1 = {
  config: { weaponProperties: { dis: 'Disarm', snd: 'Sunder', trp: 'Trip' } },
  registry: { actions: { maneuver: new Map(Object.entries(names).map(([id, name]) => [id, { id, name, activation: { type: 'attack' } }])) } },
  models: { components: { Action } },
};

const { registerDefaults } = await import('../../src/scripts/registry.mjs');
registerDefaults();
const { maneuverWeapons, defaultWeapon, rememberWeapon } = await import('../../src/scripts/weapons.mjs');
const { getOrSynthesize } = await import('../../src/scripts/item.mjs');
const { outcomesOf, movedData, registerOutcomes } = await import('../../src/scripts/outcomes.mjs');

const makeActor = (...items) => {
  const actor = {
    isOwner: true,
    flags: {},
    system: { attributes: { cmbAbility: 'str' } },
    getFlag: (scope, key) => actor.flags[scope]?.[key],
    update: async (data) => Object.entries(data).forEach(([k, v]) => setProperty(actor, k, v)),
  };
  actor.items = new Collection(items.map((i) => [i._id, new Item(i, { parent: actor })]));
  actor.items.filter = (f) => [...actor.items].filter(f);
  return actor;
};
const weapon = (id, properties = [], system = {}) => ({
  _id: id,
  name: id,
  type: 'weapon',
  system: {
    equipped: true, held: '1h', enh: 2, properties, baseTypes: ['Longsword'], weaponGroups: ['heavyBlades'],
    description: { value: 'A sword.' },
    actions: [{
      name: 'Attack', actionType: 'mwak', attackBonus: '1', range: { units: 'reach' },
      ability: { attack: 'str', damage: 'str', damageMult: 1 },
      damage: { parts: [{ formula: '1d8' }] },
      conditionals: { a: { name: 'Mixed', modifiers: { x: { target: 'attack' }, y: { target: 'damage' } } }, b: { name: 'Damage', modifiers: { z: { target: 'damage' } } } },
    }],
    ...system,
  },
});
const idsOf = (list) => list.map((i) => i.id);
const actionOf = (item) => Object.values(item.system.actions)[0];

let passed = 0;
const test = async (name, fn) => { await fn(); passed++; console.log(`ok  ${name}`); };

await test('which weapons qualify', () => {
  const bow = weapon('bow', ['trp']);
  bow.system.actions[0].actionType = 'rwak';
  const actor = makeActor(weapon('sword'), weapon('flail', ['trp', 'dis']), bow, weapon('packed', ['trp'], { equipped: false }));
  assert.deepEqual(idsOf(maneuverWeapons(actor, 'disarm')), ['sword', 'flail']);
  assert.deepEqual(idsOf(maneuverWeapons(actor, 'trip')), ['flail']);
  assert.deepEqual(maneuverWeapons(actor, 'grapple'), []);
});

await test('the default is last time\'s, else the main hand\'s', async () => {
  const actor = makeActor(weapon('dagger', ['trp'], { held: 'oh' }), weapon('sword'));
  assert.equal(defaultWeapon(actor, 'disarm').id, 'sword');
  assert.equal(defaultWeapon(actor, 'trip'), null, 'only the off hand can trip');
  await rememberWeapon(actor, 'trip', actor.items.get('dagger'));
  assert.equal(defaultWeapon(actor, 'trip').id, 'dagger');
  await rememberWeapon(actor, 'disarm', null);
  assert.equal(defaultWeapon(actor, 'disarm'), null, 'unarmed is remembered too');
  await rememberWeapon(actor, 'sunder', { id: 'sold' });
  assert.equal(defaultWeapon(actor, 'sunder').id, 'sword');
});

await test('pf1-equipment-profiles\' hands are used when it is active', () => {
  const actor = makeActor(weapon('sword'), weapon('staff'));
  const usage = (item) => (item.id === 'staff' ? { hands: 2, side: 'both' } : null);
  game.modules.set('pf1-equipment-profiles', { active: true, api: { hands: { usage } } });
  assert.deepEqual(idsOf(maneuverWeapons(actor, 'sunder')), ['staff']);
  game.modules.clear();
});

await test('disarm with a disarm weapon', () => {
  const actor = makeActor(weapon('flail', ['dis']));
  const item = getOrSynthesize(actor, 'disarm', { weapon: actor.items.get('flail') });
  assert.equal(item.id, 'flail');
  assert.equal(item.name, 'flail');
  assert.ok(item.prepared);
  assert.deepEqual(item.system.baseTypes, ['Longsword', 'Disarm']);
  assert.deepEqual(item.system.weaponGroups, ['heavyBlades', 'Deft Maneuvers']);
  assert.match(item.system.description.value, /disarm/i);
  const action = actionOf(item);
  assert.equal(action.actionType, 'mcman');
  assert.equal(action.maneuverType, 'disarm');
  assert.equal(action.attackBonus, '1 + 2[Disarm]');
  assert.equal(action.range.units, 'reach');
  assert.equal(action.damage, undefined);
  assert.deepEqual(action.conditionals, { a: { name: 'Mixed', modifiers: { x: { target: 'attack' } } } });
  assert.equal(actionOf(actor.items.get('flail')).actionType, 'mwak', 'the weapon itself is untouched');
});

await test('sunder rolls the weapon\'s damage; trip has no bonus of its own', () => {
  const actor = makeActor(weapon('axe', ['trp']));
  const axe = actor.items.get('axe');
  const sunder = actionOf(getOrSynthesize(actor, 'sunder', { weapon: axe }));
  assert.deepEqual(sunder.damage.parts, [{ formula: '1d8' }]);
  assert.deepEqual(sunder.ability, { attack: 'str', damage: 'str', damageMult: 1 });
  assert.equal(sunder.attackBonus, '1');
  assert.equal(Object.keys(sunder.conditionals).length, 2);
  assert.equal(actionOf(getOrSynthesize(actor, 'trip', { weapon: axe })).attackBonus, '1');
  assert.equal(getOrSynthesize(actor, 'trip').type, 'attack');
});

await test('a customized maneuver keeps its own settings', () => {
  const own = {
    _id: 'mine', name: 'Trip', type: 'attack',
    system: { subType: 'maneuver', actions: [{ isCombatManeuver: true, actionType: 'mcman', maneuverType: 'trip', attackBonus: '3', ability: { attack: 'dex' }, notes: { effect: ['Mine'] } }] },
  };
  const actor = makeActor(own, weapon('axe', ['trp']));
  const action = actionOf(getOrSynthesize(actor, 'trip', { weapon: actor.items.get('axe') }));
  assert.equal(action.attackBonus, '3 + 1');
  assert.equal(action.ability.attack, 'dex');
  assert.deepEqual(action.notes.effect, ['Mine']);
});

await test('what a result allows', () => {
  const roll = (total, extra = {}) => ({ total, isNat1: false, isNat20: false, ...extra });
  assert.deepEqual(outcomesOf('disarm', roll(20), 20), { disarm: 1 });
  assert.deepEqual(outcomesOf('disarm', roll(30), 20), { disarm: 2 });
  assert.deepEqual(outcomesOf('disarm', roll(11), 20), { drop: false });
  assert.deepEqual(outcomesOf('disarm', roll(10), 20), { drop: true });
  assert.deepEqual(outcomesOf('disarm', roll(10, { isNat20: true }), 20), { disarm: 1 });
  assert.deepEqual(outcomesOf('disarm', roll(25, { isNat1: true }), 20), { drop: false });
  assert.deepEqual(outcomesOf('trip', roll(10), 20), { drop: true, prone: true });
  assert.deepEqual(outcomesOf('trip', roll(30), 20), { drop: false, prone: false });
  assert.deepEqual(outcomesOf('sunder', roll(1), 20), {});
});

await test('a taken weapon brings its linked children, under new ids', async () => {
  const staff = weapon('staff', [], { quantity: 1, links: { children: [{ uuid: '.Item.off' }] } });
  const daggers = weapon('daggers', [], { quantity: 3 });
  const actor = makeActor(staff, weapon('off'), daggers);
  const data = movedData(actor, [actor.items.get('staff')]);
  assert.deepEqual(data.map((d) => d.name), ['staff', 'off']);
  assert.ok(data.every((d) => d._id.startsWith('new') && d.system.equipped === false));
  assert.equal(data[0].system.links.children[0].uuid, `.Item.${data[1]._id}`);

  // Through the query, as a player's click reaches the GM.
  const log = [];
  const target = { createEmbeddedDocuments: async (_t, d) => log.push(['create', d[0].name, d[0].system.quantity]) };
  Object.assign(actor, {
    updateEmbeddedDocuments: async (_t, u) => log.push(['update', u[0]['system.quantity']]),
    deleteEmbeddedDocuments: async (_t, d) => log.push(['delete', ...d]),
  });
  globalThis.fromUuid = async (uuid) => (uuid === 'from' ? actor : target);
  registerOutcomes();
  const query = CONFIG.queries['pf1-combat-maneuvers.gm'];
  await query({ fn: 'moveItems', args: { from: 'from', to: 'to', ids: ['daggers'] } });
  assert.deepEqual(log, [['create', 'daggers', 1], ['update', 2]], 'one dagger of the stack');
  log.length = 0;
  await query({ fn: 'moveItems', args: { from: 'from', to: 'to', ids: ['staff'] } });
  assert.deepEqual(log, [['create', 'staff', 1], ['delete', 'staff']]);
  game.user.isGM = false;
  assert.equal(query({ fn: 'moveItems', args: {} }), null);
});

console.log(`\n${passed} passed`);
