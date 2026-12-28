import { describe, expect, it } from 'vitest';
import { fromPgBossQueueName, toPgBossQueueName } from './pgBossQueues';

describe('pg-boss queue names', () => {
  it.each([
    ['maintenance-fanout:sla-timer', 'maintenance-fanout/sla-timer'],
    ['rmm-device-sync:0b1f:7c2e', 'rmm-device-sync/0b1f/7c2e'],
    ['global-replenish', 'global-replenish'],
  ])('stores %s as %s and reads it back', (id, queueName) => {
    expect(toPgBossQueueName(id)).toBe(queueName);
    expect(toPgBossQueueName(queueName)).toBe(queueName);
    expect(fromPgBossQueueName(queueName)).toBe(id);
  });

  it('never produces a name pg-boss refuses', () => {
    expect(toPgBossQueueName('a b:c@d')).toMatch(/^[\w.\-/]+$/);
  });
});
