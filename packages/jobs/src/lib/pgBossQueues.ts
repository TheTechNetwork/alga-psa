/**
 * pg-boss 12 accepts only letters, digits, `_`, `-`, `.` and `/` in a queue
 * name, while our schedule ids separate their parts with colons (for example
 * `maintenance-fanout:sla-timer`). Those ids are stored with the jobs and used
 * throughout the app, so only the name handed to pg-boss changes.
 *
 * Keep in step with server/migrations/20261228170000_upgrade_pgboss_schema_to_v12.cjs,
 * which renames the queues of existing installs the same way.
 */
export function toPgBossQueueName(name: string): string {
  return name.replace(/:/g, '/').replace(/[^\w.\-/]/g, '_');
}

/** The schedule id behind a pg-boss queue name. */
export function fromPgBossQueueName(queueName: string): string {
  return queueName.replace(/\//g, ':');
}

/**
 * pg-boss 12 reads these from the queue; pg-boss 10 took the first and last from
 * its constructor and never retried in less than a second when backing off.
 */
export const PGBOSS_QUEUE_DEFAULTS = {
  retryLimit: 3,
  retryDelay: 1,
  retryBackoff: true,
} as const;
