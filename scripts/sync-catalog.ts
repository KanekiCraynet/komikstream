// Local catalog sync. Usage:
//   DATABASE_URL=... node scripts/sync-catalog.ts [--limit 10] [--slug disastrous-necromancer]
// Node 24 strips types natively; imports stay relative (no ~ alias).
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../app/generated/prisma/client.ts";
import { syncCatalog, type SyncDb } from "../app/lib/sync.server.ts";

const args = process.argv.slice(2);
const get = (name: string) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
if (!process.env.DATABASE_URL) { console.error("DATABASE_URL required"); process.exit(1); }

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL, max: 3 }),
});
try {
  const result = await syncCatalog(prisma as unknown as SyncDb, {
    limit: Number(get("--limit") ?? 10),
    slug: get("--slug"),
    log: (m) => console.log(m),
  });
  console.log(JSON.stringify(result));
} finally {
  await prisma.$disconnect();
}
