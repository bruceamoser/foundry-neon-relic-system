import { test } from 'node:test';
import assert from 'node:assert/strict';
import { archiveRetiredNotes } from '../src/system/migration.mjs';

function setup({ fail = false, deletions = [] } = {}) {
  const records = [];
  const makeItem = (uuid, type, description = '') => ({
    uuid,
    type,
    name: type === 'talent' ? 'The Confessor' : 'Original note',
    system: { description },
    toObject() {
      return { name: this.name, type, system: this.system };
    },
    async delete() {
      assert.ok(records[0].getFlag('neon-relic', 'retiredNotes').some(record => record.uuid === uuid));
      deletions.push(uuid);
    },
    async update(changes) {
      this.changes = changes;
    },
  });
  const world = makeItem('Item.world', 'darkSecret', 'World note');
  const owned = makeItem('Actor.agent.Item.owned', 'darkSecret', 'Agent note');
  const synthetic = makeItem('Scene.scene.Token.token.Actor.agent.Item.note', 'darkSecret', 'Token note');
  const talent = makeItem('Actor.agent.Item.talent', 'talent', 'Share a Dark Secret or confess a fear.');
  const unrelated = makeItem('Actor.agent.Item.gear', 'gear');
  globalThis.game = {
    items: [world],
    actors: [{ items: [owned, talent, unrelated] }],
    scenes: [{ tokens: [{ actorLink: false, actor: { items: [synthetic] } }] }],
    journal: records,
  };
  globalThis.CONST = { DOCUMENT_OWNERSHIP_LEVELS: { NONE: 0 } };
  globalThis.foundry = {
    documents: {
      JournalEntry: {
        async create(data) {
          if (fail) return null;
          const journal = {
            data,
            getFlag(scope, key) {
              return this.data.flags[scope][key];
            },
            async setFlag(scope, key, value) {
              this.data.flags[scope][key] = value;
            },
          };
          records.push(journal);
          return journal;
        },
      },
    },
  };
  return { records, deletions, talent, unrelated };
}

test('archives legacy world, owned and synthetic notes before deletion, and updates the old talent', async () => {
  const { records, deletions, talent, unrelated } = setup();
  await archiveRetiredNotes();
  assert.equal(records[0].data.ownership.default, 0);
  assert.equal(records[0].getFlag('neon-relic', 'retiredNotes').length, 3);
  assert.equal(deletions.length, 3);
  assert.equal(talent.changes['system.corruptionCost'], 2);
  assert.match(talent.changes['system.description'], /a fear, a failing, or a burden/);
  assert.equal(unrelated.changes, undefined);
  await archiveRetiredNotes();
  assert.equal(records.length, 1);
  assert.equal(records[0].getFlag('neon-relic', 'retiredNotes').length, 3);
});

test('does not delete notes when the archive cannot be saved', async () => {
  const { deletions } = setup({ fail: true });
  await assert.rejects(archiveRetiredNotes(), /Unable to preserve/);
  assert.deepEqual(deletions, []);
});

test('legacy subtype cannot be created and is absent from the standard item dialog', async () => {
  globalThis.Item = class {
    static async createDialog(_data, _createOptions, options) {
      return options.types;
    }
  };
  const { NeonRelicItem } = await import('../src/item/item-document.mjs');
  globalThis.game = { documentTypes: { Item: ['weapon', 'darkSecret', 'anchor'] } };
  assert.deepEqual(await NeonRelicItem.createDialog(), ['weapon', 'anchor']);
  assert.equal(await NeonRelicItem.createDialog({ type: 'darkSecret' }), null);
  assert.equal(await new NeonRelicItem()._preCreate({ type: 'darkSecret' }), false);
});
