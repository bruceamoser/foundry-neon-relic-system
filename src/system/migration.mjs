import { ITEM_DEFAULT_ICONS, isGenericIcon } from './item-icons.mjs';

/**
 * Data migration framework for Neon Relic.
 * Handles version upgrades and data schema changes.
 */

/** Current system data version */
const CURRENT_VERSION = '0.12.2';

/**
 * Migration registry — each entry runs once when upgrading past its version.
 */
const MIGRATIONS = [
  {
    version: '0.12.2',
    title: 'Archive retired character notes and update the Confessor',
    migrate: archiveRetiredNotes,
  },
  {
    version: '0.9.4',
    title: 'Reveal information cards by default',
    migrate: async () => {
      let updated = 0;
      const reveal = async item => {
        if (item.type !== 'informationCard') return;
        if (item.system.revealed === false) {
          await item.update({ 'system.revealed': true });
          updated++;
        }
      };
      for (const item of game.items ?? []) await reveal(item);
      for (const actor of game.actors ?? []) {
        for (const item of actor.items) await reveal(item);
      }
      console.log(`neon-relic | Revealed ${updated} information cards`);
    },
  },
  {
    version: '0.4.1',
    title: 'Apply per-type default icons to items using generic images',
    migrate: async () => {
      let updated = 0;

      // Sidebar (world) items
      for (const item of game.items ?? []) {
        const def = ITEM_DEFAULT_ICONS[item.type];
        if (def && isGenericIcon(item.img)) {
          await item.update({ img: def });
          updated++;
        }
      }

      // Actor-embedded items
      for (const actor of game.actors ?? []) {
        for (const item of actor.items) {
          const def = ITEM_DEFAULT_ICONS[item.type];
          if (def && isGenericIcon(item.img)) {
            await item.update({ img: def });
            updated++;
          }
        }
      }

      console.log(`neon-relic | Applied per-type default icons to ${updated} items`);
    },
  },
  {
    version: '0.4.0',
    title: 'Add Total/Spent XP fields to agent experience',
    migrate: async () => {
      const agents = game.actors.filter(a => a.type === 'agent');
      let migrated = 0;
      for (const actor of agents) {
        const xp = actor.system.experience;
        if (xp.total === undefined || xp.spent === undefined) {
          await actor.update({
            'system.experience.total': xp.current ?? 0,
            'system.experience.spent': 0,
          });
          migrated++;
        }
      }
      console.log(`neon-relic | Migrated ${migrated} agents XP to three-track model (total/spent)`);
    },
  },
  {
    version: '0.3.0',
    title: 'Backfill CL field on consumable items',
    migrate: async () => {
      const consumables = game.items.filter(i => i.type === 'consumable' && i.system.cl === undefined);
      let migrated = 0;
      for (const item of consumables) {
        await item.update({ 'system.cl': 1 });
        migrated++;
      }
      console.log(`neon-relic | Migrated ${migrated} consumable items with CL=1 default`);
    },
  },
  {
    version: '0.2.0',
    title: 'Set creationComplete for pre-existing agents',
    migrate: async () => {
      const agents = game.actors.filter(a => a.type === 'agent');
      let migrated = 0;
      for (const actor of agents) {
        if (!actor.system.creationComplete && actor.system.division) {
          await actor.update({ 'system.creationComplete': true });
          migrated++;
        }
      }
      console.log(`neon-relic | Migrated ${migrated} pre-existing agents to creationComplete=true`);
    },
  },
];

/**
 * Keep a GM-only copy of retired items before removing them from a world.
 * Include synthetic actors so unlinked tokens retain their original notes.
 */
export async function archiveRetiredNotes() {
  const actors = [...(game.actors ?? [])];
  for (const scene of game.scenes ?? []) {
    for (const token of scene.tokens) {
      if (!token.actorLink && token.actor) actors.push(token.actor);
    }
  }
  const items = new Map();
  for (const item of game.items ?? []) items.set(item.uuid, item);
  for (const actor of actors) {
    for (const item of actor.items) items.set(item.uuid, item);
  }
  const retired = [...items.values()].filter(item => item.type === 'darkSecret');
  if (retired.length) {
    let archive = game.journal.find(j => j.getFlag('neon-relic', 'retiredNotesArchive') === true);
    const records = new Map(
      (archive?.getFlag('neon-relic', 'retiredNotes') ?? []).map(record => [record.uuid, record]),
    );
    for (const item of retired) {
      records.set(item.uuid, { uuid: item.uuid, item: item.toObject() });
    }
    const backup = [...records.values()];
    if (archive) {
      await archive.setFlag('neon-relic', 'retiredNotes', backup);
    } else {
      archive = await foundry.documents.JournalEntry.create({
        name: 'Archived character notes',
        ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE },
        flags: { 'neon-relic': { retiredNotesArchive: true, retiredNotes: backup } },
        pages: [
          {
            name: 'Archive',
            type: 'text',
            text: {
              content: '<p>Original character notes are preserved in this journal’s exported JSON.</p>',
              format: 1,
            },
          },
        ],
      });
    }
    const saved = archive?.getFlag('neon-relic', 'retiredNotes') ?? [];
    if (retired.some(item => !saved.some(record => record.uuid === item.uuid))) {
      throw new Error('Unable to preserve retired character notes.');
    }
    for (const item of retired) await item.delete();
  }

  // Existing copies of this talent may predate the corrected compendium text.
  for (const item of items.values()) {
    if (item.type !== 'talent' || item.name !== 'The Confessor') continue;
    if (!/dark[ -]+secret/i.test(item.system.description ?? '')) continue;
    await item.update({
      'system.frequency': 'per-case-file',
      'system.corruptionCost': 2,
      'system.description':
        "Spend a quiet moment outside combat listening to one ally share a fear, a failing, or a burden they have been carrying. Both you and the ally heal 1d4 Corruption. Limit: once per target per scene. The same ally may not confess again to receive Corruption healing until at least one scene has passed; partial confessions or trivial admissions don't count.",
    });
  }
}

/**
 * Check if data migration is needed and run pending migrations.
 * Called during the 'ready' hook.
 */
export async function migrateWorld() {
  if (!game.user.isGM || (game.users.activeGM && game.users.activeGM.id !== game.user.id)) return;

  const currentVersion = game.settings.get('neon-relic', 'systemMigrationVersion') ?? '0.0.0';
  if (currentVersion === CURRENT_VERSION) return;

  ui.notifications.info(
    game.i18n.format('NEONRELIC.Migration.Start', {
      from: currentVersion,
      to: CURRENT_VERSION,
    }),
    { permanent: true },
  );

  // Run pending migrations in order
  for (const migration of MIGRATIONS) {
    if (foundry.utils.isNewerVersion(migration.version, currentVersion)) {
      console.log(`neon-relic | Running migration: ${migration.title} (${migration.version})`);
      try {
        await migration.migrate();
        console.log(`neon-relic | Migration ${migration.version} complete`);
      } catch (err) {
        console.error(`neon-relic | Migration ${migration.version} failed:`, err);
        ui.notifications.error(
          game.i18n.format('NEONRELIC.Migration.Error', {
            version: migration.version,
            error: err.message,
          }),
        );
        return; // Stop on failure
      }
    }
  }

  // Update version stamp
  await game.settings.set('neon-relic', 'systemMigrationVersion', CURRENT_VERSION);
  ui.notifications.info(game.i18n.localize('NEONRELIC.Migration.Complete'), {
    permanent: true,
  });
}

/**
 * Register the migration version setting.
 */
export function registerMigrationSetting() {
  game.settings.register('neon-relic', 'systemMigrationVersion', {
    name: 'System Migration Version',
    scope: 'world',
    config: false,
    type: String,
    default: '0.0.0',
  });
}
