// tests/reputation.test.js

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  addThreshold,
  removeThreshold,
  getUserRep,
  setUserRep,
  giveRep,
  removeRep,
  getRepConfig,
  checkAndApplyRewards,
} from '../src/services/reputation.js';

// ─── Helpers ─────────────────────────────────────────────────────────────────

/**
 * Builds a minimal in-memory database mock that matches the client.db interface
 * used by the reputation service.
 */
function buildMockClient(initialData = {}) {
  const store = new Map(Object.entries(initialData));
  return {
    db: {
      get: async (key) => store.get(key) ?? null,
      set: async (key, value) => { store.set(key, value); },
      delete: async (key) => { store.delete(key); },
      list: async (prefix) => Array.from(store.keys()).filter(k => k.startsWith(prefix)),
    },
    // expose raw store for assertions
    _store: store,
  };
}

/**
 * Builds a minimal guild config that includes a `reputation` section.
 */
function buildMockClientWithConfig(repConfig) {
  const store = new Map();
  // The service reads guildConfig.reputation via getGuildConfig → client.db.get('guild:<id>:config')
  store.set('guild:guild1:config', { reputation: repConfig });

  return {
    db: {
      get: async (key) => store.get(key) ?? null,
      set: async (key, value) => { store.set(key, value); },
      delete: async (key) => { store.delete(key); },
      list: async (prefix) => Array.from(store.keys()).filter(k => k.startsWith(prefix)),
    },
    guilds: { cache: new Map() },
    _store: store,
  };
}

// ─── addThreshold ─────────────────────────────────────────────────────────────

test('addThreshold adds a new threshold and sorts ascending', () => {
  const cfg = { enabled: true, thresholds: [{ points: 50, roleId: 'r50' }], announceChannel: null };
  const updated = addThreshold(cfg, 10, 'r10');

  assert.equal(updated.thresholds.length, 2);
  assert.equal(updated.thresholds[0].points, 10);
  assert.equal(updated.thresholds[1].points, 50);
});

test('addThreshold throws when duplicate points value', () => {
  const cfg = { enabled: true, thresholds: [{ points: 10, roleId: 'r10' }], announceChannel: null };
  assert.throws(() => addThreshold(cfg, 10, 'r10b'), { message: /already exists/ });
});

test('addThreshold throws for non-positive points', () => {
  const cfg = { enabled: true, thresholds: [], announceChannel: null };
  assert.throws(() => addThreshold(cfg, 0, 'r0'));
  assert.throws(() => addThreshold(cfg, -5, 'r-5'));
});

test('addThreshold throws when threshold limit is exceeded', () => {
  const thresholds = Array.from({ length: 20 }, (_, i) => ({ points: i + 1, roleId: `r${i}` }));
  const cfg = { enabled: true, thresholds, announceChannel: null };
  assert.throws(() => addThreshold(cfg, 100, 'r100'), { message: /limit/ });
});

// ─── removeThreshold ──────────────────────────────────────────────────────────

test('removeThreshold removes the matching threshold', () => {
  const cfg = {
    enabled: true,
    thresholds: [
      { points: 10, roleId: 'r10' },
      { points: 50, roleId: 'r50' },
    ],
    announceChannel: null,
  };
  const updated = removeThreshold(cfg, 10);
  assert.equal(updated.thresholds.length, 1);
  assert.equal(updated.thresholds[0].points, 50);
});

test('removeThreshold throws when threshold does not exist', () => {
  const cfg = { enabled: true, thresholds: [], announceChannel: null };
  assert.throws(() => removeThreshold(cfg, 999), { message: /No threshold found/ });
});

// ─── getUserRep / setUserRep ──────────────────────────────────────────────────

test('getUserRep returns zero for an unknown user', async () => {
  const client = buildMockClient();
  const rep = await getUserRep(client, 'guild1', 'user1');
  assert.equal(rep.points, 0);
});

test('setUserRep persists and getUserRep retrieves data', async () => {
  const client = buildMockClient();
  await setUserRep(client, 'guild1', 'user1', { points: 42 });
  const rep = await getUserRep(client, 'guild1', 'user1');
  assert.equal(rep.points, 42);
});

test('getUserRep never returns negative points', async () => {
  const client = buildMockClient({ 'guild:guild1:rep:user1': { points: -10 } });
  const rep = await getUserRep(client, 'guild1', 'user1');
  assert.equal(rep.points, 0);
});

// ─── giveRep ─────────────────────────────────────────────────────────────────

test('giveRep resets points to zero after giving', async () => {
  const client = buildMockClient();
  const result = await giveRep(client, 'guild1', 'admin1', 'user1', 5);
  assert.equal(result.points, 0);
  assert.equal(result.temporaryPoints, 5);
  assert.equal(result.gained, 5);
  assert.equal(result.reset, true);
});

test('giveRep calculates temporary points correctly with existing points', async () => {
  const client = buildMockClient({ 'guild:guild1:rep:user1': { points: 10 } });
  const result = await giveRep(client, 'guild1', 'admin1', 'user1', 3);
  assert.equal(result.points, 0);
  assert.equal(result.temporaryPoints, 13);
  assert.equal(result.gained, 3);
});

test('giveRep throws when giver equals target (self-rep)', async () => {
  const client = buildMockClient();
  await assert.rejects(
    () => giveRep(client, 'guild1', 'user1', 'user1', 1),
    { message: /Self-rep/ }
  );
});

test('giveRep throws for invalid amount (0)', async () => {
  const client = buildMockClient();
  await assert.rejects(() => giveRep(client, 'guild1', 'admin1', 'user1', 0));
});

test('giveRep throws for invalid amount (over 1000)', async () => {
  const client = buildMockClient();
  await assert.rejects(() => giveRep(client, 'guild1', 'admin1', 'user1', 1001));
});

// ─── removeRep ───────────────────────────────────────────────────────────────

test('removeRep decreases the users point total', async () => {
  const client = buildMockClient({ 'guild:guild1:rep:user1': { points: 20 } });
  const result = await removeRep(client, 'guild1', 'admin1', 'user1', 5);
  assert.equal(result.points, 15);
  assert.equal(result.lost, 5);
});

test('removeRep floors at zero and only removes what is available', async () => {
  const client = buildMockClient({ 'guild:guild1:rep:user1': { points: 3 } });
  const result = await removeRep(client, 'guild1', 'admin1', 'user1', 10);
  assert.equal(result.points, 0);
  assert.equal(result.lost, 3); // only 3 were actually removed
});

test('removeRep from a user with zero points returns zero', async () => {
  const client = buildMockClient();
  const result = await removeRep(client, 'guild1', 'admin1', 'user1', 5);
  assert.equal(result.points, 0);
  assert.equal(result.lost, 0);
});

// ─── checkAndApplyRewards ────────────────────────────────────────────────────

test('checkAndApplyRewards returns empty array when thresholds list is empty', async () => {
  const config = { enabled: true, thresholds: [], announceChannel: null };

  // Build a minimal guild mock
  const mockRole = { id: 'role1', name: 'Rep Role' };
  const mockMember = {
    roles: {
      cache: new Map(),
      add: async () => {},
    },
  };
  const mockGuild = {
    id: 'guild1',
    members: { fetch: async () => mockMember },
    roles: { cache: new Map([['role1', mockRole]]) },
  };

  // Need a minimal client mock (not used when thresholds is empty)
  const client = buildMockClient();
  const newRoles = await checkAndApplyRewards(client, mockGuild, 'user1', 100, config);
  assert.deepEqual(newRoles, []);
});

test('checkAndApplyRewards skips roles the member already holds', async () => {
  const config = {
    enabled: true,
    thresholds: [{ points: 10, roleId: 'role1' }],
    announceChannel: null,
  };

  const mockRole = { id: 'role1', name: 'Rep Role' };
  const added = [];
  const mockMember = {
    roles: {
      cache: new Map([['role1', mockRole]]), // already has it
      add: async (role) => { added.push(role); },
    },
  };
  const mockGuild = {
    id: 'guild1',
    members: { fetch: async () => mockMember },
    roles: { cache: new Map([['role1', mockRole]]) },
  };

  const client = buildMockClient();
  const newRoles = await checkAndApplyRewards(client, mockGuild, 'user1', 50, config);
  assert.equal(newRoles.length, 0); // no new roles granted
  assert.equal(added.length, 0);
});

test('checkAndApplyRewards grants eligible threshold roles', async () => {
  const config = {
    enabled: true,
    thresholds: [
      { points: 10, roleId: 'role10' },
      { points: 50, roleId: 'role50' },
    ],
    announceChannel: null,
  };

  const role10 = { id: 'role10', name: 'Bronze' };
  const role50 = { id: 'role50', name: 'Silver' };
  const added = [];
  const mockMember = {
    roles: {
      cache: new Map(), // has no roles yet
      add: async (role) => { added.push(role); },
    },
  };
  const mockGuild = {
    id: 'guild1',
    members: { fetch: async () => mockMember },
    roles: { cache: new Map([['role10', role10], ['role50', role50]]) },
  };

  const client = buildMockClient();
  const newRoles = await checkAndApplyRewards(client, mockGuild, 'user1', 60, config);

  // Both thresholds are <= 60 points, so both should be granted
  assert.equal(newRoles.length, 2);
  assert.equal(added.length, 2);
});
