// Shared by the seeder (local CLI) and the app: the issue property that marks a replayed demo request.
// No Forge imports here, so the seeder runs outside Forge.
export const SEED_PROPERTY = 'pileup.seed';

/** The demo seeder's metadata for a replayed request. A real request has none. */
export interface SeedMeta {
  v: 1;
  id: string;
  created: string;
  site: string;
  channel: string;
  org: string;
  name: string;
  email: string;
}
