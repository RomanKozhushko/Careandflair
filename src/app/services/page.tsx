import Link from "next/link";
import { ServiceCatalogue } from "@/homepage/ServiceCatalogue";
import { Header } from "@/layout/Header";
import { Footer } from "@/layout/Footer";
import { getPublicContentBundle } from "@/lib/siteContent";
import { pageMetadata } from "@/lib/seo";

export const revalidate = 3600;

export const metadata = pageMetadata({
  title: "Property Reset & Turnover Services | Care & Flair",
  description: "Prepare your property for a move, new tenants, viewings or sale across Bromley, South East London, Kent and Medway.",
  path: "/services",
});

export default async function ServicesPage() {
  const content = await getPublicContentBundle();
  return (
    <div className="bg-[var(--cf-ivory)]">
      <Header content={content} />
      <main>
        <h1 className="mx-auto max-w-[1280px] px-4 pt-10 text-sm font-bold uppercase tracking-widest text-[var(--cf-cherry)] sm:px-6 lg:px-8">Our services</h1>
        <ServiceCatalogue groups={content.serviceGroups} />
        <div className="pb-16 text-center">
          <Link href="/quote" className="inline-block rounded-xl bg-[var(--cf-cherry)] px-7 py-4 font-bold text-white">Get a quote</Link>
        </div>
      </main>
      <Footer content={content} />
    </div>
  );
}
