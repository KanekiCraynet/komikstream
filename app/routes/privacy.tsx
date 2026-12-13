import { data } from "react-router";
import { publicCacheHeaders } from "~/lib/cache-headers";
import type { Route } from "./+types/privacy";
import { seoMeta } from "~/lib/seo";
import InfoPage from "~/components/InfoPage";

export function meta() {
  return seoMeta({ title: "Kebijakan Privasi — KuroManga", description: "Kebijakan privasi KuroManga: data akun, bookmark, dan riwayat baca yang disimpan.", path: "/privacy" });
}

export default function PrivacyPage() {
  return (
    <InfoPage title="Kebijakan Privasi">
      <p>
        KuroManga menyimpan data akun yang diperlukan untuk bookmark, riwayat baca, dan preferensi.
      </p>
      <h2>Data yang disimpan</h2>
      <ul>
        <li>Email dan ID pengguna Clerk untuk masuk.</li>
        <li>Bookmark dan riwayat baca untuk konten komik.</li>
        <li>Preferensi seperti mode baca.</li>
        <li>Untuk tamu, bookmark dan riwayat baca tersimpan lokal di perangkatmu (localStorage) dan tidak dikirim ke server kami.</li>
      </ul>
      <h2>Penghapusan</h2>
      <p>
        Kamu dapat menghapus akun dari halaman Akun. Penghapusan akan menghapus data pengguna, bookmark, dan riwayat yang tersimpan. Data lokal tamu dapat dihapus kapan saja dari halaman Bookmark dan Riwayat baca, atau dengan membersihkan data situs di browser.
      </p>
      <h2>Pelacakan</h2>
      <p>
        Saat ini kami hanya menyimpan data produk yang tercantum di atas. Jika analitik atau iklan ditambahkan di kemudian hari, halaman ini akan diperbarui.
      </p>
    </InfoPage>
  );
}

export function headers({ loaderHeaders }: { loaderHeaders: Headers }) {
  return loaderHeaders;
}

export function loader({ request }: Route.LoaderArgs) {
  return data(null, { headers: publicCacheHeaders(request, 86400, 604800) });
}
