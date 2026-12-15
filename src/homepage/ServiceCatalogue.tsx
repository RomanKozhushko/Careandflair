import { visibleSorted } from "@/lib/content";
import type { ServiceGroup } from "@/lib/types";
import type { VisualEditorAdapter } from "@/lib/visualEditor";

const resource = "service-groups";
const addStyle = "rounded-full border border-dashed border-current px-5 py-2 font-bold text-[var(--cf-cherry)]";

export function ServiceCatalogue({ groups, editor }: { groups: ServiceGroup[]; editor?: VisualEditorAdapter }) {
  const visible = visibleSorted(groups);
  if (!editor && !visible.length) return null;

  return (
    <section id="solutions" className="mx-auto max-w-[1280px] scroll-mt-24 space-y-10 px-4 py-10 sm:px-6 lg:px-8">
      {visible.map((group) => {
        const index = groups.indexOf(group);
        const heading = (
          <div className={editor ? "pt-10" : ""}>
            <h2 className="font-serif text-3xl font-semibold tracking-tight text-[var(--cf-navy)] lg:text-5xl">
              {editor ? editor.text(resource, [index, "title"], group.title) : group.title}
            </h2>
            <p className="mt-3 text-lg text-[var(--cf-text-soft)]">
              {editor ? editor.text(resource, [index, "description"], group.description) : group.description}
            </p>
          </div>
        );
        return (
          <section key={group.id} className="space-y-6">
            {editor ? editor.block("Section", heading, { resource, arrayPath: [], index }) : heading}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {visibleSorted(group.services).map((service, position) => {
                const item = group.services.indexOf(service);
                const path = [index, "services", item];
                const card = (
                  <article className="h-full rounded-2xl border border-[var(--cf-border)] bg-[var(--cf-cream-card)] p-6">
                    <span aria-hidden className="text-sm font-bold tracking-widest text-[var(--cf-cherry)]">{String(position + 1).padStart(2, "0")}</span>
                    <h3 className="mt-3 text-lg font-extrabold text-[var(--cf-navy)]">
                      {editor ? editor.text(resource, [...path, "title"], service.title) : service.title}
                    </h3>
                    <p className="mt-2 leading-6 text-[var(--cf-text-soft)]">
                      {editor ? editor.text(resource, [...path, "description"], service.description) : service.description}
                    </p>
                  </article>
                );
                return (
                  <div key={service.id}>
                    {editor ? editor.block("Service", card, { resource, arrayPath: [index, "services"], index: item }) : card}
                  </div>
                );
              })}
            </div>
            {editor && <button type="button" className={addStyle} onClick={() => editor.addService(index)}>+ Add service</button>}
          </section>
        );
      })}
      {editor && <button type="button" className={addStyle} onClick={() => editor.addService()}>+ Add service section</button>}
    </section>
  );
}
