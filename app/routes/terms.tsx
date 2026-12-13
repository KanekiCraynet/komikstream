import { data, Link } from "react-router";
import { publicCacheHeaders } from "~/lib/cache-headers";
import type { Route } from "./+types/terms";
import { seoMeta } from "~/lib/seo";
import InfoPage from "~/components/InfoPage";

export function meta() {
  return seoMeta({ title: "Ketentuan Layanan — KuroManga", description: "Ketentuan layanan KuroManga untuk penggunaan situs dan konten.", path: "/terms" });
}

export default function TermsPage() {
  return (
    <InfoPage title="Ketentuan Layanan">
      <p>Dengan menggunakan KuroManga, kamu menyetujui ketentuan berikut.</p>
      <h2>Penggunaan</h2>
      <ul>
        <li>Konten hanya untuk penggunaan pribadi dan nonkomersial.</li>
        <li>Kamu tidak boleh mengambil (scraping), menerbitkan ulang, atau menyebarluaskan konten.</li>
        <li>Pendaftaran akun bersifat opsional; kamu bertanggung jawab atas keamanan akunmu.</li>
      </ul>
      <h2>Konten</h2>
      <ul>
        <li>KuroManga mengumpulkan konten yang tersedia untuk publik dari sumber pihak ketiga.</li>
        <li>Kami tidak menyimpan konten berhak cipta di server kami.</li>
        <li>Merek dagang adalah milik pemiliknya masing-masing.</li>
      </ul>
      <h2>Batasan Tanggung Jawab</h2>
      <p>
        Layanan disediakan &quot;apa adanya&quot;. Kami tidak bertanggung jawab atas kerugian yang timbul dari penggunaan atau ketidakmampuan menggunakan layanan.
      </p>
      <h2>Perubahan</h2>
      <p>
        Ketentuan dapat berubah; penggunaan yang berlanjut setelah perubahan berarti kamu menerima ketentuan yang baru.
      </p>
      <h2>Kontak</h2>
      <p>
        Ada pertanyaan? Lihat <Link to="/contact">halaman kontak</Link> atau email ke <a href="mailto:support@kuromanga.id">support@kuromanga.id</a>.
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
