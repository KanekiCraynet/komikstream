import { prisma } from "~/lib/db.server";

/**
 * Minimal structural type for the Prisma transaction client used below.
 * The generated Prisma client is not present in this checkout, so the
 * real `Prisma.TransactionClient` type cannot be imported; annotating
 * the callbacks keeps `tsc` from reporting a new implicit-`any` error
 * for each `$transaction` callback (the pre-existing ones were the same
 * class of error). Runtime behaviour is unchanged.
 */
type Tx = {
  subscription: {
    findUnique: (args: any) => Promise<any>;
    findFirst: (args: any) => Promise<any>;
    upsert: (args: any) => Promise<any>;
    update: (args: any) => Promise<any>;
    updateMany: (args: any) => Promise<any>;
  };
  user: {
    update: (args: any) => Promise<any>;
  };
};

export async function getSubscriptionStatus(userId: string) {
  const now = new Date();
  const subscription = await prisma.subscription.findFirst({
    where: {
      userId,
      OR: [
        { status: "active", endsAt: { gt: now } },
        { status: "grace", graceUntil: { gt: now } },
      ],
    },
    orderBy: { updatedAt: "desc" },
    select: {
      status: true,
      provider: true,
      externalId: true,
      endsAt: true,
      graceUntil: true,
    },
  });
  return {
    tier: subscription ? ("premium" as const) : ("free" as const),
    subscription,
  };
}

export async function cancelSubscription(userId: string) {
  await prisma.$transaction(async (tx: Tx) => {
    await tx.subscription.updateMany({
      where: { userId, status: "active" },
      data: { status: "cancelled", endsAt: new Date() },
    });
    const now = new Date();
    const remaining = await tx.subscription.findFirst({
      where: {
        userId,
        OR: [
          { status: "active", endsAt: { gt: now } },
          { status: "grace", graceUntil: { gt: now } },
        ],
      },
      select: { id: true },
    });
    await tx.user.update({
      where: { id: userId },
      data: { tier: remaining ? "premium" : "free" },
    });
  });
  return { ok: true };
}

/**
 * Internal mutations — only reachable via webhook/admin routes.
 */
export async function activateSubscription(userId: string, externalId: string) {
  const endsAt = new Date();
  endsAt.setMonth(endsAt.getMonth() + 1);

  await prisma.$transaction(async (tx: Tx) => {
    // Idempotency: replayed webhook must not extend an active subscription.
    const existing = await tx.subscription.findUnique({
      where: { externalId },
      select: { status: true, userId: true },
    });
    if (existing && existing.userId !== userId) {
      throw new Error("SUBSCRIPTION_OWNER_MISMATCH");
    }
    if (existing && existing.status === "active") return;
    // Replay guard: a stale success callback for the same trxId must not
    // resurrect a subscription that already reached a terminal state
    // (expired/cancelled). A new payment always carries a new trxId, so
    // the same trxId can never legitimately re-activate it.
    if (
      existing &&
      (existing.status === "expired" || existing.status === "cancelled")
    ) {
      return;
    }

    await tx.subscription.upsert({
      where: { externalId },
      update: { status: "active", endsAt, graceUntil: null },
      create: {
        userId,
        provider: "ipaymu",
        externalId,
        status: "active",
        endsAt,
      },
    });
    await tx.user.update({
      where: { id: userId },
      data: { tier: "premium" },
    });
  });
}

/**
 * Enter the 3-day grace period for a pending iPaymu payment
 * (statusCode "6"). Same replay guards as activation: a replayed grace
 * callback must not extend a still-valid grace period, must not
 * downgrade an 'active' subscription to 'grace', and must not revive a
 * terminal (expired/cancelled) subscription.
 */
export async function enterGracePeriod(userId: string, externalId: string) {
  const graceUntil = new Date();
  graceUntil.setDate(graceUntil.getDate() + 3);

  await prisma.$transaction(async (tx: Tx) => {
    const existing = await tx.subscription.findUnique({
      where: { externalId },
      select: { status: true, userId: true, graceUntil: true },
    });
    if (existing && existing.userId !== userId) {
      throw new Error("SUBSCRIPTION_OWNER_MISMATCH");
    }
    // Out-of-order grace callback must not downgrade an active subscription.
    if (existing && existing.status === "active") return;
    // Terminal states stay terminal: same trxId cannot revive them.
    if (
      existing &&
      (existing.status === "expired" || existing.status === "cancelled")
    ) {
      return;
    }
    // Replay of the same grace callback must not extend a grace period
    // that is still in effect.
    if (
      existing &&
      existing.status === "grace" &&
      existing.graceUntil &&
      existing.graceUntil > new Date()
    ) {
      return;
    }

    await tx.subscription.upsert({
      where: { externalId },
      update: { status: "grace", graceUntil },
      create: {
        userId,
        provider: "ipaymu",
        externalId,
        status: "grace",
        graceUntil,
      },
    });
    await tx.user.update({
      where: { id: userId },
      data: { tier: "premium" },
    });
  });
}

export async function expireSubscription(externalId: string) {
  await prisma.$transaction(async (tx: Tx) => {
    const sub = await tx.subscription.findUnique({
      where: { externalId },
      select: { userId: true },
    });
    if (!sub) return;
    await tx.subscription.update({
      where: { externalId },
      data: { status: "expired", endsAt: new Date() },
    });
    const now = new Date();
    // A remaining grace subscription still grants premium, so it must
    // keep the user tier — previously only 'active' was considered.
    const anyActive = await tx.subscription.findFirst({
      where: {
        userId: sub.userId,
        OR: [
          { status: "active" },
          { status: "grace", graceUntil: { gt: now } },
        ],
      },
      select: { id: true },
    });
    if (!anyActive) {
      await tx.user.update({
        where: { id: sub.userId },
        data: { tier: "free" },
      });
    }
  });
}
