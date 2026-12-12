import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "~/generated/prisma/client";

if (process.env.NODE_ENV === "production") {
  for (const key of ["DATABASE_URL", "APP_URL"]) {
    if (!process.env[key]) console.error(`[env] ${key} is not set`);
  }
  if (process.env.APP_URL && !process.env.APP_URL.startsWith("https://"))
    console.error("[env] APP_URL should be https in production");
  if (Boolean(process.env.CLERK_SECRET_KEY) !== Boolean(process.env.CLERK_PUBLISHABLE_KEY))
    console.error("[env] Clerk keys must be set as a pair");
}

const globalForPrisma = globalThis as unknown as { prisma: PrismaClient | undefined };

// Serverless: cap pool per instance (Supabase pooler is transaction-mode
// pgbouncer on :6543); default pg pool of 10/instance exhausts it under fan-out.
export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    adapter: new PrismaPg({
      connectionString: process.env.DATABASE_URL,
      max: 5,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 5_000,
    }),
  });
globalForPrisma.prisma = prisma;
