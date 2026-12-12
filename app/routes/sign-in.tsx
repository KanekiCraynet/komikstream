import { SignIn } from "@clerk/react-router";
import type { Route } from "./+types/sign-in";
import { clerkEnabled } from "~/lib/auth.server";
import { seoMeta } from "~/lib/seo";

export function meta() {
  return seoMeta({ title: "Sign in — KuroManga", noindex: true });
}

export async function loader(_args: Route.LoaderArgs) {
  return { enabled: clerkEnabled };
}

export default function SignInPage({ loaderData }: Route.ComponentProps) {
  if (!loaderData.enabled) {
    return (
      <main className="flex min-h-screen items-center justify-center">
        <p className="text-muted">Sign-in is currently disabled.</p>
      </main>
    );
  }
  return (
    <main className="flex min-h-screen items-center justify-center">
      <SignIn />
    </main>
  );
}
