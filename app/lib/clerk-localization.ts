import { idID } from "@clerk/localizations";
import type { ComponentProps } from "react";
import type { ClerkProvider } from "@clerk/react-router";

type Localization = ComponentProps<typeof ClerkProvider>["localization"];

// Clerk's applicationName ("My Application") comes from the Clerk dashboard
// display config and cannot be set from code; rename it there to KuroManga.
// Until then, override every user-visible title that interpolates it so the
// auth cards never show the placeholder name.
// ponytail: cast — localizations bundles a newer @clerk/shared type copy
// than react-router; runtime object is plain strings. Drop when versions align.
export const clerkLocalization = {
  ...idID,
  // idID ships no input placeholders; Clerk falls back to English without these.
  formFieldInputPlaceholder__emailAddress: "Masukkan alamat email",
  formFieldInputPlaceholder__emailAddress_username: "Masukkan email atau nama pengguna",
  formFieldInputPlaceholder__username: "Masukkan nama pengguna",
  formFieldInputPlaceholder__password: "Masukkan kata sandi",
  formFieldInputPlaceholder__phoneNumber: "Masukkan nomor telepon",
  formFieldInputPlaceholder__firstName: "Nama depan",
  formFieldInputPlaceholder__lastName: "Nama belakang",
  signIn: {
    ...idID.signIn,
    start: {
      ...idID.signIn?.start,
      title: "Masuk ke KuroManga",
    },
  },
  signUp: {
    ...idID.signUp,
    start: {
      ...idID.signUp?.start,
      title: "Buat akun KuroManga",
      titleCombined: "Buat akun KuroManga",
    },
  },
} as unknown as Localization & typeof idID;
