import { data } from "react-router";
import { publicCacheHeaders } from "~/lib/cache-headers";
import type { Route } from "./+types/contact";
import { seoMeta } from "~/lib/seo";
import InfoPage from "~/components/InfoPage";

export function meta() {
  return seoMeta({ title: "Kontak — KuroManga", description: "Hubungi KuroManga untuk pertanyaan, laporan konten, dan permintaan penghapusan.", path: "/contact" });
}

export default function ContactPage() {
  return (
    <InfoPage title="Kontak">
      <p>Ada pertanyaan, laporan, atau permintaan penghapusan konten? Hubungi kami lewat email berikut:</p>
      <ul>
        <li><strong>DMCA / hak cipta:</strong> <a href="mailto:dmca@kuromanga.id">dmca@kuromanga.id</a></li>
        <li><strong>Laporan penyalahgunaan:</strong> <a href="mailto:abuse@kuromanga.id">abuse@kuromanga.id</a></li>
        <li><strong>Umum / bantuan:</strong> <a href="mailto:support@kuromanga.id">support@kuromanga.id</a></li>
      </ul>
      <p>Kami berusaha membalas dalam 48 jam pada hari kerja.</p>
    </InfoPage>
  );
}

export function headers({ loaderHeaders }: { loaderHeaders: Headers }) {
  return loaderHeaders;
}

export function loader({ request }: Route.LoaderArgs) {
  return data(null, { headers: publicCacheHeaders(request, 86400, 604800) });
}
