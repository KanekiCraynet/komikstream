/** Shared shell for footer info pages (Kontak, DMCA, Privasi, Ketentuan). */
export default function InfoPage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
      <h1 className="ks-h2">{title}</h1>
      <div className="mt-6 space-y-5 text-[15px] leading-7 text-white/70 [&_a]:font-semibold [&_a]:text-purple-soft [&_a]:underline [&_a]:underline-offset-2 hover:[&_a]:text-white [&_h2]:pt-2 [&_h2]:font-display [&_h2]:text-lg [&_h2]:font-bold [&_h2]:text-white [&_li]:pl-1 [&_strong]:text-white/90 [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5">
        {children}
      </div>
    </main>
  );
}
