import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * In-memory Prisma stand-in. `~/lib/db.server` imports the generated
 * Prisma client, which does not exist in this checkout, so the module
 * is mocked before `subscription.server` loads it. `$transaction`
 * invokes its callback with the mock tx, exactly like the real client
 * would for these code paths.
 */
type Sub = {
  userId: string;
  status: string;
  externalId: string;
  endsAt: Date | null;
  graceUntil: Date | null;
  provider: string;
};

const state = vi.hoisted(() => {
  const subs = new Map<string, Sub>();
  const userUpdates: { id: string; tier: string }[] = [];

  function condMatches(sub: Sub, cond: any): boolean {
    if (cond.status && sub.status !== cond.status) return false;
    if (cond.endsAt?.gt && !(sub.endsAt && sub.endsAt > cond.endsAt.gt))
      return false;
    if (
      cond.graceUntil?.gt &&
      !(sub.graceUntil && sub.graceUntil > cond.graceUntil.gt)
    )
      return false;
    return true;
  }

  function whereMatches(sub: Sub, where: any): boolean {
    if (!where) return true;
    if (where.userId && sub.userId !== where.userId) return false;
    if (where.status && sub.status !== where.status) return false;
    if (where.OR) return where.OR.some((c: any) => condMatches(sub, c));
    return true;
  }

  const tx = {
    subscription: {
      findUnique: vi.fn(async ({ where }: any) => {
        const sub = subs.get(where.externalId);
        return sub ? { ...sub } : null;
      }),
      findFirst: vi.fn(async ({ where }: any) => {
        for (const sub of subs.values()) {
          if (whereMatches(sub, where)) return { ...sub };
        }
        return null;
      }),
      upsert: vi.fn(async ({ where, update, create }: any) => {
        const existing = subs.get(where.externalId);
        const next: Sub = existing
          ? { ...existing, ...update }
          : {
              ...create,
              endsAt: create.endsAt ?? null,
              graceUntil: create.graceUntil ?? null,
            };
        subs.set(where.externalId, next);
        return { ...next };
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const existing = subs.get(where.externalId);
        if (!existing) throw new Error("SUBSCRIPTION_NOT_FOUND");
        const next = { ...existing, ...data };
        subs.set(where.externalId, next);
        return { ...next };
      }),
      updateMany: vi.fn(async () => ({ count: 0 })),
    },
    user: {
      update: vi.fn(async ({ where, data }: any) => {
        userUpdates.push({ id: where.id, tier: data.tier });
        return { id: where.id, ...data };
      }),
    },
  };

  const prisma = {
    ...tx,
    $transaction: vi.fn(async (cb: any) => cb(tx)),
  };

  return { subs, userUpdates, prisma };
});

vi.mock("~/lib/db.server", () => ({ prisma: state.prisma }));

import {
  activateSubscription,
  enterGracePeriod,
  expireSubscription,
} from "./subscription.server";

const USER = "user-1";
const TRX = "trx-1";

function seed(partial: Partial<Sub> & { externalId: string }) {
  const sub: Sub = {
    userId: USER,
    status: "active",
    endsAt: null,
    graceUntil: null,
    provider: "ipaymu",
    ...partial,
  };
  state.subs.set(sub.externalId, sub);
  return sub;
}

function get(externalId: string) {
  return state.subs.get(externalId);
}

describe("activateSubscription", () => {
  beforeEach(() => {
    state.subs.clear();
    state.userUpdates.length = 0;
  });

  it("activates a first payment for 1 month and sets tier premium", async () => {
    await activateSubscription(USER, TRX);
    const sub = get(TRX);
    expect(sub?.status).toBe("active");
    expect(sub?.endsAt).toBeInstanceOf(Date);
    expect(sub!.endsAt!.getTime()).toBeGreaterThan(Date.now());
    expect(state.userUpdates).toEqual([{ id: USER, tier: "premium" }]);
  });

  it("(a) replayed success after expiry does NOT re-activate", async () => {
    const endsAt = new Date("2026-11-01T00:00:00Z");
    seed({ externalId: TRX, status: "expired", endsAt });
    await activateSubscription(USER, TRX);
    expect(get(TRX)?.status).toBe("expired");
    expect(get(TRX)?.endsAt).toEqual(endsAt);
    expect(state.userUpdates).toEqual([]);
  });

  it("(a) replayed success after cancellation does NOT re-activate", async () => {
    seed({ externalId: TRX, status: "cancelled", endsAt: new Date() });
    await activateSubscription(USER, TRX);
    expect(get(TRX)?.status).toBe("cancelled");
    expect(state.userUpdates).toEqual([]);
  });

  it("(b) duplicate success while active is a no-op", async () => {
    const endsAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    seed({ externalId: TRX, status: "active", endsAt });
    await activateSubscription(USER, TRX);
    expect(get(TRX)?.status).toBe("active");
    expect(get(TRX)?.endsAt).toEqual(endsAt);
    expect(state.userUpdates).toEqual([]);
  });
});

describe("enterGracePeriod", () => {
  beforeEach(() => {
    state.subs.clear();
    state.userUpdates.length = 0;
  });

  it("creates a 3-day grace period on first grace callback", async () => {
    const before = Date.now();
    await enterGracePeriod(USER, TRX);
    const sub = get(TRX);
    expect(sub?.status).toBe("grace");
    expect(sub?.graceUntil).toBeInstanceOf(Date);
    expect(sub!.graceUntil!.getTime()).toBeGreaterThan(before);
    expect(sub!.graceUntil!.getTime()).toBeLessThanOrEqual(
      before + 3 * 24 * 60 * 60 * 1000 + 1000,
    );
    expect(state.userUpdates).toEqual([{ id: USER, tier: "premium" }]);
  });

  it("(c) replayed grace does NOT extend a still-valid grace period", async () => {
    await enterGracePeriod(USER, TRX);
    // Pin graceUntil to a known value so any extension is detectable
    // even if the replay runs within the same millisecond.
    const pinned = new Date("2027-01-01T00:00:00Z");
    get(TRX)!.graceUntil = pinned;
    state.userUpdates.length = 0;
    await enterGracePeriod(USER, TRX);
    expect(get(TRX)?.status).toBe("grace");
    expect(get(TRX)?.graceUntil).toEqual(pinned);
    expect(state.userUpdates).toEqual([]);
  });

  it("(d) grace does NOT overwrite an active subscription", async () => {
    const endsAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    seed({ externalId: TRX, status: "active", endsAt, graceUntil: null });
    await enterGracePeriod(USER, TRX);
    expect(get(TRX)?.status).toBe("active");
    expect(get(TRX)?.endsAt).toEqual(endsAt);
    expect(get(TRX)?.graceUntil).toBeNull();
    expect(state.userUpdates).toEqual([]);
  });

  it("grace does NOT revive an expired subscription", async () => {
    seed({ externalId: TRX, status: "expired", endsAt: new Date() });
    await enterGracePeriod(USER, TRX);
    expect(get(TRX)?.status).toBe("expired");
    expect(get(TRX)?.graceUntil).toBeNull();
    expect(state.userUpdates).toEqual([]);
  });
});

describe("expireSubscription with grace considered", () => {
  beforeEach(() => {
    state.subs.clear();
    state.userUpdates.length = 0;
  });

  it("keeps tier premium when another grace subscription is still valid", async () => {
    seed({ externalId: "trx-a", status: "active" });
    seed({
      externalId: "trx-b",
      status: "grace",
      graceUntil: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000),
    });
    await expireSubscription("trx-a");
    expect(get("trx-a")?.status).toBe("expired");
    expect(state.userUpdates).toEqual([]);
  });

  it("downgrades tier to free when nothing active or in grace remains", async () => {
    seed({ externalId: "trx-a", status: "active" });
    await expireSubscription("trx-a");
    expect(state.userUpdates).toEqual([{ id: USER, tier: "free" }]);
  });
});
