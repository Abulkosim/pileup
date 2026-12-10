// Fake of @forge/events Queue: push() validates like v2+ (data must sit in `body`, at most 50 events) and records
// the events; the test delivers them to the consumer.
export interface Pushed {
  queue: string;
  body: Record<string, unknown>;
  delayInSeconds?: number;
  concurrency?: { key: string; limit: number };
  jobId: string;
}

export const pushed: Pushed[] = [];
let jobs = 0;

export class FakeQueue {
  constructor(readonly params: { key: string }) {}
  async push(events: unknown) {
    const list = (Array.isArray(events) ? events : [events]) as Partial<Pushed>[];
    if (!list.length) throw new Error('No events to push');
    if (list.length > 50) throw new Error('Too many events');
    const jobId = `job-${++jobs}`;
    for (const e of list) {
      if (!e || typeof e.body !== 'object' || e.body === null || Array.isArray(e.body)) throw new Error('Event body must be an object.');
      if (JSON.stringify(e.body).length > 100_000) throw new Error('Payload too big');
      pushed.push({ queue: this.params.key, body: e.body, delayInSeconds: e.delayInSeconds, concurrency: e.concurrency, jobId });
    }
    return { jobId };
  }
  getJob() {
    throw new Error('not faked');
  }
}
