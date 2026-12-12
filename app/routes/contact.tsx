import { publicCacheHeaders } from "~/lib/cache-headers";
export function meta() {
  return [{ title: "Contact — KuroManga" }];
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

export function headers({ request }: { request: Request }) {
  return publicCacheHeaders(request);
}
