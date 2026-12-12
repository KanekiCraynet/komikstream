import { Form, Link, redirect } from "react-router";
import type { Route } from "./+types/account";
import { prisma } from "~/lib/db.server";
import {
  clerkEnabled,
  deleteClerkUser,
  getCurrentUserId,
} from "~/lib/auth.server";
import { paymentEnabled } from "~/lib/ipaymu.server";
import {
  cancelSubscription,
  getSubscriptionStatus,
} from "~/lib/subscription.server";
import { requireSameOrigin } from "~/lib/csrf.server";
import { seoMeta } from "~/lib/seo";

export function headers() {
  return { "Cache-Control": "private, no-store" };
}

export function meta() {
  return seoMeta({ title: "Akun — KuroManga", noindex: true });
}

export async function loader(args: Route.LoaderArgs) {
  const userId = await getCurrentUserId(args);
  if (!userId) return { user: null, sub: null };

  const [user, sub] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, tier: true },
    }),
    paymentEnabled
      ? getSubscriptionStatus(userId)
      : Promise.resolve({ tier: "free" as const, subscription: null }),
  ]);
  return { user, sub };
}

export async function action(args: Route.ActionArgs) {
  const originError = requireSameOrigin(args.request);
  if (originError) return originError;
  const userId = await getCurrentUserId(args);
  if (!userId) return { ok: false };

  const form = await args.request.formData();
  const intent = String(form.get("intent") ?? "");

  if (intent === "cancel-subscription") {
    await cancelSubscription(userId);
    return { ok: true };
  }
  if (intent === "delete-account") {
    // Local Prisma id != Clerk id: resolve clerkId first so the Clerk
    // account can be deleted too. Without this, signing in again would
    // resurrect the account via the getCurrentUserId upsert.
    const dbUser = await prisma.user.findUnique({
      where: { id: userId },
      select: { clerkId: true },
    });
    if (!dbUser) {
      return { ok: false, error: "Account not found." };
    }
    if (!clerkEnabled) {
      return {
        ok: false,
        error: "Account deletion unavailable: authentication is disabled.",
      };
    }
    if (!dbUser.clerkId) {
      return {
        ok: false,
        error: "Account deletion failed: no linked Clerk account found.",
      };
    }
    // Clerk first, then Prisma. If Clerk deletion fails, keep the local
    // row so the failure is visible instead of a fake success.
    try {
      await deleteClerkUser(dbUser.clerkId);
    } catch {
      return {
        ok: false,
        error: "Account deletion failed: could not delete the Clerk account.",
      };
    }
    try {
      // Cascade: bookmarks + history via onDelete: Cascade in schema
      await prisma.user.delete({ where: { id: userId } });
    } catch {
      // Clerk account is already gone but the local row remains: surface
      // this as an error, never as a successful deletion.
      return {
        ok: false,
        error:
          "Account deletion partially failed: Clerk account deleted but local data could not be removed. Please contact support.",
      };
    }
    throw redirect("/");
  }
  return { ok: false };
}

export default function AccountPage({ loaderData }: Route.ComponentProps) {
  const { user, sub } = loaderData;

  if (!user) {
    return (
      <main className="flex min-h-[calc(100dvh-4rem)] items-center justify-center px-4 py-10">
        <section className="ks-panel w-full max-w-md text-center">
          <h1 className="text-2xl font-extrabold tracking-tight">Akun</h1>
          <p className="mt-2 text-sm leading-6 text-muted">Masuk untuk mengelola bookmark, riwayat, dan preferensi.</p>
          <div className="mt-6 flex justify-center gap-3">
            <Link to="/sign-in" className="ks-focus ks-btn-primary">Masuk</Link>
            <Link to="/sign-up" className="ks-focus ks-btn-ghost">Daftar</Link>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="max-w-xl mx-auto p-4 space-y-6">
      <h1 className="text-xl font-bold">Akun</h1>
      <p className="text-sm text-muted">Email: {user.email}</p>

      <section>
        <h2 className="text-lg font-semibold mb-2">Langganan</h2>
        <p className="text-sm text-muted">
          Tier:{" "}
          <span
            className={
              sub?.tier === "premium" ? "text-yellow-400 font-semibold" : ""
            }
          >
            {sub?.tier ?? "free"}
          </span>
        </p>
        {sub?.subscription?.endsAt && (
          <p className="text-xs text-faint">
            {sub.subscription.status === "grace"
              ? "Masa tenggang sampai"
              : "Berakhir"}
            : {new Date(sub.subscription.endsAt).toLocaleDateString()}
          </p>
        )}
        {sub?.tier === "premium" && (
          <Form method="post" className="mt-2">
            <input type="hidden" name="intent" value="cancel-subscription" />
            <button className="text-sm text-red-400 hover:text-red-300">
              Batalkan langganan
            </button>
          </Form>
        )}
      </section>

      <section>
        <h2 className="text-lg font-semibold mb-2">Zona berbahaya</h2>
        <Form
          method="post"
          onSubmit={(e) => {
            if (!confirm("Hapus akun? Bookmark dan riwayat akan terhapus."))
              e.preventDefault();
          }}
        >
          <input type="hidden" name="intent" value="delete-account" />
          <button className="rounded border border-red-500 px-3 py-1 text-sm text-red-400 hover:bg-red-500/10">
            Hapus akun
          </button>
        </Form>
      </section>
    </main>
  );
}
