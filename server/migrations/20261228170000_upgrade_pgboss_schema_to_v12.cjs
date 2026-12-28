/**
 * pg-boss 12 cannot migrate the schema that pg-boss 10 created (version 24 or
 * lower): it refuses to start on it. Move the old schema aside, let pg-boss 12
 * create its own, and carry over the queues, the cron schedules and every job
 * that has not finished. Finished jobs are not copied: pg-boss 10 deleted them
 * after a few days anyway.
 *
 * Fresh installs already have the pg-boss 12 schema from
 * 20241201203600_create_job_scheduler.cjs, so this does nothing there. If it is
 * interrupted, running it again picks up where it stopped: jobs keep their ids,
 * and the old schema is dropped only once everything has been copied.
 */
const { PgBoss } = require('pg-boss');

const OLD_SCHEMA = 'pgboss_v10';
const OLDEST_UPGRADABLE_VERSION = 25;
const BATCH_SIZE = 500;

// Same rule as toPgBossQueueName in packages/jobs/src/lib/pgBossQueues.ts:
// pg-boss 12 refuses the colons our schedule ids contain.
const newName = (name) => name.replace(/:/g, '/').replace(/[^\w.\-/]/g, '_');

// Same values as PGBOSS_QUEUE_DEFAULTS there. pg-boss 10 took them from the
// constructor, pg-boss 12 reads them from the queue.
const QUEUE_DEFAULTS = { retryLimit: 3, retryDelay: 1, retryBackoff: true };

// pg-boss runs multi-statement commands on its own connection, so it has to see
// the renamed schema.
exports.config = { transaction: false };

async function hasTable(knex, schema, table) {
  const { rows } = await knex.raw('SELECT to_regclass(?) IS NOT NULL AS found', [`${schema}.${table}`]);
  return rows[0].found;
}

async function moveOldSchemaAside(knex) {
  if (!(await hasTable(knex, 'pgboss', 'version'))) return;
  const row = await knex.withSchema('pgboss').from('version').first('version');
  if (!row || row.version >= OLDEST_UPGRADABLE_VERSION) return;
  await knex.raw('ALTER SCHEMA pgboss RENAME TO ??', [OLD_SCHEMA]);
}

function withoutEmpty(options) {
  return Object.fromEntries(
    Object.entries(options).filter(([, value]) => value !== null && value !== undefined),
  );
}

async function copyQueues(knex, boss) {
  const queues = await knex
    .withSchema(OLD_SCHEMA)
    .from('queue')
    .whereRaw(`name NOT LIKE '\\_\\_pgboss%'`)
    // A dead letter queue has to exist before the queue that refers to it.
    .orderByRaw('dead_letter IS NOT NULL, name');

  for (const queue of queues) {
    await boss.createQueue(newName(queue.name), {
      ...QUEUE_DEFAULTS,
      ...withoutEmpty({
        policy: queue.policy,
        retryLimit: queue.retry_limit,
        retryDelay: queue.retry_delay,
        retryBackoff: queue.retry_backoff,
        expireInSeconds: queue.expire_seconds,
        retentionSeconds: queue.retention_minutes === null ? null : queue.retention_minutes * 60,
        deadLetter: queue.dead_letter && newName(queue.dead_letter),
      }),
    });
  }
  return queues.map((queue) => queue.name);
}

async function copySchedules(knex, boss) {
  const schedules = await knex.withSchema(OLD_SCHEMA).from('schedule');
  for (const schedule of schedules) {
    await boss.schedule(newName(schedule.name), schedule.cron, schedule.data, {
      ...schedule.options,
      tz: schedule.timezone || 'UTC',
    });
  }
  return schedules.length;
}

async function copyUnfinishedJobs(knex, boss, queueName) {
  // A job that was running is handed out again only after its expiry, and a job
  // that already ran keeps only the attempts it has left, as in pg-boss 10.
  const jobs = await knex
    .withSchema(OLD_SCHEMA)
    .from('job')
    .where({ name: queueName })
    .whereRaw(`(state = 'created' OR (state IN ('retry', 'active') AND retry_count < retry_limit))`)
    .orderBy('created_on')
    .select(
      'id', 'data', 'priority', 'singleton_key', 'retry_delay', 'retry_backoff',
      knex.raw(`CASE WHEN state = 'created' THEN retry_limit ELSE retry_limit - retry_count - 1 END AS retry_limit`),
      knex.raw(`CASE WHEN state = 'active' THEN started_on + expire_in ELSE start_after END AS start_after`),
      knex.raw('GREATEST(1, ceil(extract(epoch FROM expire_in)))::int AS expire_seconds'),
      knex.raw('GREATEST(1, ceil(extract(epoch FROM keep_until - start_after)))::int AS retention_seconds'),
    );

  for (let i = 0; i < jobs.length; i += BATCH_SIZE) {
    await boss.insert(
      newName(queueName),
      jobs.slice(i, i + BATCH_SIZE).map((job) => withoutEmpty({
        id: job.id,
        data: job.data,
        priority: job.priority,
        singletonKey: job.singleton_key,
        retryLimit: job.retry_limit,
        retryDelay: job.retry_delay,
        retryBackoff: job.retry_backoff,
        startAfter: job.start_after,
        expireInSeconds: job.expire_seconds,
        retentionSeconds: job.retention_seconds,
      })),
    );
  }
  return jobs.length;
}

exports.up = async function up(knex) {
  await moveOldSchemaAside(knex);
  if (!(await hasTable(knex, OLD_SCHEMA, 'version'))) return;

  const { host, port, database, user, password, ssl } = knex.client.config.connection;
  const boss = new PgBoss({
    host, port, database, user, password,
    ...(ssl === undefined ? {} : { ssl }),
    // Only copy: no cron or maintenance runs from inside a migration.
    schedule: false,
    supervise: false,
  });
  boss.on('error', (error) => console.error('pg-boss error during the schema upgrade:', error));

  await boss.start();
  try {
    const queues = await copyQueues(knex, boss);
    const schedules = await copySchedules(knex, boss);
    let jobs = 0;
    for (const queue of queues) {
      jobs += await copyUnfinishedJobs(knex, boss, queue);
    }
    console.log(`pg-boss schema upgraded: ${queues.length} queues, ${schedules} schedules, ${jobs} unfinished jobs carried over`);
  } finally {
    await boss.stop();
  }

  // The same extra indexes the first pg-boss migration creates.
  await knex.raw(`CREATE INDEX IF NOT EXISTS idx_pgboss_jobs_tenant ON pgboss.job ((data->>'tenantId'))`);
  await knex.raw(`CREATE INDEX IF NOT EXISTS idx_pgboss_jobs_name_tenant ON pgboss.job (name, (data->>'tenantId'))`);
  await knex.raw('CREATE INDEX IF NOT EXISTS idx_pgboss_jobs_state_created ON pgboss.job (state, created_on)');

  await knex.raw('DROP SCHEMA ?? CASCADE', [OLD_SCHEMA]);
};

// pg-boss 10 cannot read the new schema and its own schema is gone, so there is
// nothing to go back to.
exports.down = async function down() {};
