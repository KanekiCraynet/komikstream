import { SignUp } from "@clerk/react-router";
import { useRouteLoaderData } from "react-router";
import type { Route } from "./+types/sign-up";
import { clerkEnabled } from "~/lib/auth.server";
import { seoMeta } from "~/lib/seo";

export function meta() {
  return seoMeta({ title: "Sign up — KuroManga", noindex: true });
}

export async function loader(_args: Route.LoaderArgs) {
  return { enabled: clerkEnabled };
}

export default function SignUpPage({ loaderData }: Route.ComponentProps) {
  const root = useRouteLoaderData("root") as { clerkProvider?: boolean } | undefined;
  if (!loaderData.enabled || !root?.clerkProvider) {
    return (
      <main className="flex min-h-screen items-center justify-center">
        <p className="text-muted">Pendaftaran sedang tidak tersedia. Coba lagi nanti.</p>
      </main>
    );
  }
  return (
    <main className="flex min-h-screen items-center justify-center">
      <SignUp routing="path" path="/sign-up" signInUrl="/sign-in" fallbackRedirectUrl="/account" />
    </main>
  );
}
