import 'reflect-metadata';
import { AppDataSource } from '../core/database';
import { DDLUtil } from './seeds/ddl-util';

interface TableRow {
  table_name: string;
}

interface IndexRow {
  tablename: string;
  indexname: string;
  indexdef: string;
}

async function verifyDatabase(): Promise<void> {
  try {
    await AppDataSource.initialize();

    const tables = (await AppDataSource.query(
      `SELECT table_name
       FROM information_schema.tables
       WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
       ORDER BY table_name;`,
    )) as TableRow[];

    console.log('\n=== 1. Physical Tables (normalized plural) ===');
    for (const row of tables) {
      console.log(` - ${row.table_name}`);
    }

    const indexes = (await AppDataSource.query(
      `SELECT tablename, indexname, indexdef
       FROM pg_indexes
       WHERE schemaname = 'public'
       ORDER BY tablename, indexname;`,
    )) as IndexRow[];

    console.log('\n=== 2. PostgreSQL B-Tree Indexes ===');
    for (const row of indexes) {
      console.log(` - [${row.tablename}] ${row.indexname}: ${row.indexdef}`);
    }

    const projectGraph = await DDLUtil.verifyRelationalQuery(AppDataSource);
    console.log('\n=== 3. TypeORM Relational Verification Query ===');
    if (!projectGraph) {
      console.log('No seeded welcome project found. Run `npm run seed` first.');
    } else {
      console.log(
        JSON.stringify(
          {
            projectId: projectGraph.id,
            projectName: projectGraph.name,
            status: projectGraph.status,
            owner: {
              id: projectGraph.owner.id,
              email: projectGraph.owner.email,
              role: projectGraph.owner.role.name,
            },
            tasks: projectGraph.tasks.map((task) => ({
              id: task.id,
              title: task.title,
              status: task.status,
              priority: task.priority,
              assignedTo: task.assignedTo?.email ?? null,
              commentsCount: task.comments.length,
            })),
          },
          null,
          2,
        ),
      );
    }
  } finally {
    if (AppDataSource.isInitialized) {
      await AppDataSource.destroy();
    }
  }
}

verifyDatabase().catch((error: unknown) => {
  console.error('[Verify] Error verifying PostgreSQL schema:', error);
  process.exit(1);
});
