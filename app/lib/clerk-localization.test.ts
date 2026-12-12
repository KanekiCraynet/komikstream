import { describe, expect, it } from "vitest";
import { clerkLocalization } from "./clerk-localization";

describe("clerkLocalization", () => {
  it("is Indonesian with KuroManga titles, no dashboard placeholder", () => {
    expect(clerkLocalization.signIn?.start?.title).toBe("Masuk ke KuroManga");
    expect(clerkLocalization.signUp?.start?.title).toBe("Buat akun KuroManga");
    expect(clerkLocalization.signIn?.start?.actionText).toBe("Belum punya akun?");
    expect(clerkLocalization.formFieldInputPlaceholder__emailAddress_username)
      .toBe("Masukkan email atau nama pengguna");
    expect(JSON.stringify(clerkLocalization.signIn?.start)).not.toContain("applicationName");
  });
});
