import { data } from "react-router";
import { publicCacheHeaders } from "~/lib/cache-headers";
import type { Route } from "./+types/contact";
import { seoMeta } from "~/lib/seo";
export function meta() {
  return seoMeta({ title: "Contact — KuroManga", description: "Hubungi KuroManga untuk pertanyaan, laporan konten, dan permintaan penghapusan.", path: "/contact" });
}

export default function ContactPage() {
  return (
    <main className="max-w-3xl mx-auto p-4 prose prose-invert">
      <h1>Contact &amp; Abuse</h1>
      <ul>
        <li>
          <strong>DMCA / Copyright:</strong> dmca@komikstream.space
        </li>
        <li>
          <strong>Abuse / Policy violation:</strong> abuse@komikstream.space
        </li>
        <li>
          <strong>General / Support:</strong> support@komikstream.space
        </li>
      </ul>
      <p>We aim to respond within 48 hours on business days.</p>
    </main>
  );
}

export function headers({ loaderHeaders }: { loaderHeaders: Headers }) {
  return loaderHeaders;
}

export function loader({ request }: Route.LoaderArgs) {
  return data(null, { headers: publicCacheHeaders(request) });
}
