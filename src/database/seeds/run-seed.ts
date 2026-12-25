import 'reflect-metadata';
import { AppDataSource } from '../../core/database';
import { DDLUtil } from './ddl-util';

async function runSeed(): Promise<void> {
  try {
    console.log('[Seed] Initializing AppDataSource connection to PostgreSQL...');
    await AppDataSource.initialize();
    console.log(
      `[Seed] Connected. Registered entities (${AppDataSource.entityMetadatas.length}): ${AppDataSource.entityMetadatas.map((m) => m.tableName).join(', ')}`,
    );

    const summary = await DDLUtil.seedDefaultData(AppDataSource);
    console.log('[Seed] Idempotent seeding finished successfully:', JSON.stringify(summary, null, 2));

    const projectGraph = await DDLUtil.verifyRelationalQuery(AppDataSource);
    if (projectGraph) {
      console.log(
        `[Seed] Relational query check OK -> Project '${projectGraph.name}' (owner=${projectGraph.owner.email}, role=${projectGraph.owner.role.name}, tasks=${projectGraph.tasks.length})`,
      );
    }
  } finally {
    if (AppDataSource.isInitialized) {
      await AppDataSource.destroy();
      console.log('[Seed] PostgreSQL connection closed cleanly.');
    }
  }
}

runSeed().catch((error: unknown) => {
  console.error('[Seed] Fatal error while executing database seed:', error);
  process.exit(1);
});
