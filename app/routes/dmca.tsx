import { data } from "react-router";
import { publicCacheHeaders } from "~/lib/cache-headers";
import type { Route } from "./+types/dmca";
import { seoMeta } from "~/lib/seo";
import InfoPage from "~/components/InfoPage";

export function meta() {
  return seoMeta({ title: "DMCA — KuroManga", description: "Kebijakan DMCA KuroManga dan cara mengajukan permintaan penghapusan konten berhak cipta.", path: "/dmca" });
}

export default function DmcaPage() {
  return (
    <InfoPage title="Pemberitahuan DMCA">
      <p>
        KuroManga menghormati hak kekayaan intelektual. Jika kamu meyakini ada konten di situs ini yang melanggar hak ciptamu, kirim pemberitahuan ke{" "}
        <a href="mailto:dmca@kuromanga.id">dmca@kuromanga.id</a> berisi:
      </p>
      <ul>
        <li>Identifikasi karya berhak cipta yang diklaim dilanggar.</li>
        <li>URL materi yang melanggar di KuroManga.</li>
        <li>Informasi kontakmu (email, alamat, nomor telepon).</li>
        <li>Pernyataan bahwa kamu meyakini dengan iktikad baik penggunaan tersebut tidak diizinkan.</li>
        <li>Pernyataan, di bawah ancaman hukuman sumpah palsu, bahwa informasi yang diberikan akurat dan kamu adalah pemegang hak atau kuasanya.</li>
        <li>Tanda tangan fisik atau elektronikmu.</li>
      </ul>
      <p>
        Kami menindaklanjuti pemberitahuan penghapusan DMCA yang valid dengan segera. Pelanggar berulang dapat dikenai penghentian akun.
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
