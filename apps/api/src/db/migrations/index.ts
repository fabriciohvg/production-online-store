import type { Migration } from 'kysely/migration';
import * as m001 from './001_auth.ts';
import * as m002 from './002_shop.ts';
import * as m003 from './003_indexes.ts';
import * as m004 from './004_sales_stats.ts';

// Listed by hand so the bundled production build carries them too.
export const migrations: Record<string, Migration> = {
  '001_auth': m001,
  '002_shop': m002,
  '003_indexes': m003,
  '004_sales_stats': m004,
};
