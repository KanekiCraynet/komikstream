import { SignUp } from "@clerk/react-router";
import { useRouteLoaderData } from "react-router";
import type { Route } from "./+types/sign-up";
import { clerkEnabled } from "~/lib/auth.server";
import { seoMeta } from "~/lib/seo";

export function meta() {
  return seoMeta({ title: "Daftar — KuroManga", noindex: true });
}

export async function loader(_args: Route.LoaderArgs) {
  return { enabled: clerkEnabled };
}

export default function SignUpPage({ loaderData }: Route.ComponentProps) {
  const root = useRouteLoaderData("root") as { clerkProvider?: boolean } | undefined;
  if (!loaderData.enabled || !root?.clerkProvider) {
    return (
      <main className="flex min-h-[calc(100dvh-4rem)] items-center justify-center px-4 py-10">
        <p className="text-muted">Pendaftaran sedang tidak tersedia. Coba lagi nanti.</p>
      </main>
    );
  }
  return (
    <main className="flex min-h-[calc(100dvh-4rem)] items-center justify-center px-4 py-10">
      <div className="relative w-full max-w-[25rem]">
        <div className="absolute inset-0 animate-pulse rounded-2xl bg-elevated" aria-hidden="true" />
        <div className="relative flex min-h-[28rem] items-start justify-center">
          <SignUp routing="path" path="/sign-up" signInUrl="/sign-in" fallbackRedirectUrl="/account" />
        </div>
      </div>
    </main>
  );
}
