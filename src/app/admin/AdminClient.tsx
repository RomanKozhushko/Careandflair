"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AdminQuoteRequests } from "@/admin/components/AdminQuoteRequests";
import type { AdminResourceKey } from "@/admin/resources";
import type { JsonRecord } from "@/admin/jsonStore";
import { ApprovedHomePage } from "@/homepage/ApprovedHomePage";
import { Footer } from "@/layout/Footer";
import { Header } from "@/layout/Header";
import type { ContentBundle } from "@/lib/content";
import type { ContentSource } from "@/lib/siteContent";
import type { EditableBlockActions, EditableResourceKey, EditableSectionActions, VisualEditorAdapter, EditableButtonConfig, EditableImageConfig } from "@/lib/visualEditor";
import type {
  Area,
  AudienceMode,
  BeforeAfterItem,
  BeforeAfterMatch,
  CtaMapping,
  FaqItem,
  GuardianPlan,
  HomepageSection,
  HomepageTransformationsContent,
  InteractiveToolsConfig,
  OptionalUpgrade,
  PricingMatrixRow,
  ProblemCategory,
  PropertyCategory,
  PropertyType,
  QuoteBuilderConfig,
  ReadinessScoresConfig,
  ServicePackage,
  SiteSettings,
  Solution,
  Visibility,
} from "@/lib/types";

type ResourceData = Record<AdminResourceKey, JsonRecord[]>;
type ResourceState = {
  source: ContentSource | "draft";
  configured: boolean;
  message?: string;
  hasDraft?: boolean;
};
type ResourceStateData = Record<AdminResourceKey, ResourceState>;
type SaveState = "idle" | "saving" | "saved" | "error";
type AdminView = "home" | "quote" | "before-after" | "packages" | "faq" | "areas" | "footer" | "settings" | "quote-requests";
type PreviewDevice = "desktop" | "tablet" | "mobile";
type UploadResponse = { success?: boolean; url?: string; publicUrl?: string; error?: string };
type HistorySnapshot = {
  data: ResourceData;
  dirtyResources: EditableResourceKey[];
};
type EditSession = HistorySnapshot & {
  key: string;
  value: string;
};

const homepageResources: EditableResourceKey[] = [
  "site-settings",
  "homepage-sections",
  "homepage-transformations",
  "cta-mappings",
  "packages",
  "service-groups",
  "guardian-plans",
  "faqs",
  "areas",
  "testimonials",
  "before-after",
];
const sidebarItems: { id: AdminView; label: string }[] = [
  { id: "home", label: "Home" },
  { id: "quote", label: "Quote" },
  { id: "before-after", label: "Before & After" },
  { id: "packages", label: "Packages" },
  { id: "faq", label: "FAQ" },
  { id: "areas", label: "Areas" },
  { id: "footer", label: "Footer" },
  { id: "settings", label: "Settings" },
  { id: "quote-requests", label: "Quote Requests" },
];
const homepageSectionLabels: Record<string, string> = {
  hero: "Hero",
  "before-after": "Before & After",
  "reset-packages": "Packages",
  "flair-solutions": "Services",
  "how-it-works": "How it Works",
  "guardian-plans": "Guardian Plans",
  "areas-served": "Areas",
  faq: "FAQ",
  "final-cta": "Final CTA",
};

function pathKey(resource: EditableResourceKey, path: Array<string | number>) {
  return `${resource}:${path.join(".")}`;
}

function isPlainRecord(value: unknown): value is JsonRecord {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function setValueAtPath<T>(source: T, path: Array<string | number>, value: unknown): T {
  const clone = structuredClone(source) as T;
  let cursor: unknown = clone;

  path.forEach((part, index) => {
    if (index === path.length - 1) {
      if (Array.isArray(cursor) && typeof part === "number") cursor[part] = value;
      else if (isPlainRecord(cursor) && typeof part === "string") cursor[part] = value;
      return;
    }

    if (Array.isArray(cursor) && typeof part === "number") cursor = cursor[part];
    else if (isPlainRecord(cursor) && typeof part === "string") cursor = cursor[part];
  });

  return clone;
}

function getValueAtPath(source: unknown, path: Array<string | number>) {
  let cursor = source;

  for (const part of path) {
    if (Array.isArray(cursor) && typeof part === "number") cursor = cursor[part];
    else if (isPlainRecord(cursor) && typeof part === "string") cursor = cursor[part];
    else return undefined;
  }

  return cursor;
}

function resourceItemsToContent(data: ResourceData): ContentBundle {
  return {
    siteSettings: (data["site-settings"][0] ?? {}) as SiteSettings,
    ctaMappings: data["cta-mappings"] as CtaMapping[],
    homepageSections: data["homepage-sections"] as HomepageSection[],
    homepageTransformations: (data["homepage-transformations"][0] ?? {}) as HomepageTransformationsContent,
    interactiveTools: (data["interactive-tools"][0] ?? {}) as InteractiveToolsConfig,
    audienceModes: data["audience-modes"] as AudienceMode[],
    problemCategories: data["problem-categories"] as ProblemCategory[],
    readinessScores: (data["readiness-scores"][0] ?? {}) as ReadinessScoresConfig,
    servicePackages: data.packages as ServicePackage[],
    propertyCategories: data["property-categories"] as PropertyCategory[],
    propertyTypes: data["property-types"] as PropertyType[],
    optionalUpgrades: data["optional-upgrades"] as OptionalUpgrade[],
    pricingMatrix: data["pricing-matrix"] as PricingMatrixRow[],
    quoteBuilderConfig: (data["quote-builder"][0] ?? {}) as QuoteBuilderConfig,
    serviceGroups: data["service-groups"] as ContentBundle["serviceGroups"],
    solutions: data.solutions as Solution[],
    guardianPlans: data["guardian-plans"] as GuardianPlan[],
    beforeAfterItems: data["before-after"] as BeforeAfterItem[],
    beforeAfterMatches: data["before-after-matches"] as BeforeAfterMatch[],
    areas: data.areas as Area[],
    faqs: data.faqs as FaqItem[],
    testimonials: data.testimonials as Visibility[],
  };
}

function snapshotData(data: ResourceData): ResourceData {
  return structuredClone(data) as ResourceData;
}

function copySuffix(items: unknown[]) {
  return `${items.length + 1}`;
}

async function compressImage(file: File): Promise<File> {
  if (file.type === "image/webp" && file.size < 1_400_000) return file;

  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 2200 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");

  if (!context) return file;
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.82));
  if (!blob || blob.size >= file.size) return file;

  return new File([blob], file.name.replace(/\.[a-z0-9]+$/i, ".webp"), { type: "image/webp" });
}

export default function AdminClient({
  initialData,
  initialResourceStates,
}: {
  initialData: ResourceData;
  initialResourceStates: ResourceStateData;
}) {
  const [view, setView] = useState<AdminView>("home");
  const [device, setDevice] = useState<PreviewDevice>("desktop");
  const [data, setData] = useState<ResourceData>(initialData);
  const [resourceStates, setResourceStates] = useState<ResourceStateData>(initialResourceStates);
  const [dirtyResources, setDirtyResources] = useState<Set<EditableResourceKey>>(() => new Set());
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [past, setPast] = useState<HistorySnapshot[]>([]);
  const [future, setFuture] = useState<HistorySnapshot[]>([]);
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(null);
  const [selectedButtonId, setSelectedButtonId] = useState<string | null>(null);
  const fileInputs = useRef<Record<string, HTMLInputElement | null>>({});
  const editSession = useRef<EditSession | null>(null);
  const draggedSection = useRef<EditableSectionActions | null>(null);

  const content = useMemo(() => resourceItemsToContent(data), [data]);
  const quoteCtaIndex = content.ctaMappings.findIndex((cta) => cta.id === "build-your-quote");
  const quoteCta = content.ctaMappings[quoteCtaIndex] ?? { id: "build-your-quote", label: "Get quote", href: "/quote" };
  const whatsappHref = content.siteSettings.headerWhatsappHref ?? `https://wa.me/${content.siteSettings.phone.replace(/\D/g, "")}`;
  const draftReady = homepageResources.every((resource) => resourceStates[resource]?.configured);
  const hasExistingDraft = homepageResources.some((resource) => resourceStates[resource]?.hasDraft || resourceStates[resource]?.source === "draft");
  const hasDirtyChanges = dirtyResources.size > 0;
  const deviceClass = device === "desktop" ? "max-w-full" : device === "tablet" ? "max-w-[820px]" : "max-w-[390px]";
  const canUndo = past.length > 0;
  const canRedo = future.length > 0;
  const homepageSectionList = useMemo(
    () =>
      (data["homepage-sections"] as HomepageSection[])
        .map((section, index) => ({ section, index, label: homepageSectionLabels[section.id] ?? section.title ?? section.id }))
        .sort((a, b) => (a.section.order ?? a.index) - (b.section.order ?? b.index)),
    [data],
  );
  const hiddenHomepageSections = homepageSectionList.filter((item) => item.section.visible === false);
  const statusText = saveState === "saving" ? "Saving" : hasDirtyChanges ? "Unsaved" : saveState === "saved" || hasExistingDraft ? "Saved" : "Ready";

  function currentSnapshot(): HistorySnapshot {
    return { data: snapshotData(data), dirtyResources: Array.from(dirtyResources) };
  }

  function pushHistory(snapshot: HistorySnapshot) {
    setPast((current) => [...current, snapshot].slice(-60));
    setFuture([]);
  }

  function markDirty(resource: EditableResourceKey) {
    setDirtyResources((current) => new Set(current).add(resource));
    setSaveState("idle");
    setNotice("");
    setError("");
  }

  function updateResourcePath(resource: EditableResourceKey, path: Array<string | number>, value: unknown, options: { recordHistory?: boolean } = {}) {
    if (options.recordHistory !== false) pushHistory(currentSnapshot());
    setData((current) => ({ ...current, [resource]: setValueAtPath(current[resource], path, value) as JsonRecord[] }));
    markDirty(resource);
  }

  async function saveResource(resource: EditableResourceKey, items: JsonRecord[] = data[resource]) {
    const response = await fetch(`/api/admin/${resource}?version=draft`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items }),
    });
    const result = (await response.json().catch(() => null)) as { items?: JsonRecord[]; source?: ContentSource | "draft"; hasDraft?: boolean; message?: string; error?: string } | null;

    if (!response.ok || !result?.items) {
      throw new Error(result?.error ?? `${resource} could not be saved.`);
    }

    setData((current) => ({ ...current, [resource]: result.items ?? current[resource] }));
    setResourceStates((current) => ({
      ...current,
      [resource]: {
        source: result.source ?? "draft",
        configured: true,
        hasDraft: result.hasDraft ?? true,
        message: result.message,
      },
    }));
  }

  async function saveDraft(options: { silent?: boolean } = {}) {
    if (!draftReady) {
      if (!options.silent) {
        setSaveState("error");
        setError("Draft saving is not available right now.");
      }
      return;
    }

    setSaveState("saving");
    setNotice(options.silent ? "Saving changes..." : "");
    setError("");

    try {
      const resources = dirtyResources.size ? Array.from(dirtyResources) : homepageResources;
      const dataToSave = snapshotData(data);
      await Promise.all(resources.map((resource) => saveResource(resource, dataToSave[resource])));
      setDirtyResources(new Set());
      setSaveState("saved");
      setNotice(options.silent ? "All changes saved in draft." : "Draft saved. The live website has not changed yet.");
    } catch (caught) {
      setSaveState("error");
      setError(caught instanceof Error ? caught.message : "Draft save failed.");
    }
  }

  async function publishDraft() {
    if (hasDirtyChanges) {
      setSaveState("error");
      setError("Changes are still saving. Publish after the draft is saved.");
      return;
    }

    if (!hasExistingDraft) {
      setSaveState("error");
      setError("There is no saved homepage draft to publish.");
      return;
    }

    if (!window.confirm("Publish the saved homepage draft to the live website?")) return;

    setSaveState("saving");
    setNotice("");
    setError("");

    try {
      await Promise.all(
        homepageResources
          .filter((resource) => resourceStates[resource]?.hasDraft || resourceStates[resource]?.source === "draft")
          .map(async (resource) => {
          const response = await fetch(`/api/admin/${resource}?action=publish`, { method: "POST" });
          const result = (await response.json().catch(() => null)) as { items?: JsonRecord[]; source?: ContentSource; error?: string } | null;

          if (!response.ok || !result?.items) {
            throw new Error(result?.error ?? `${resource} could not be published.`);
          }

          setData((current) => ({ ...current, [resource]: result.items ?? current[resource] }));
          setResourceStates((current) => ({
            ...current,
            [resource]: { ...current[resource], source: result.source ?? "supabase", configured: true, hasDraft: false },
          }));
        }),
      );
      setSaveState("saved");
      setNotice("Homepage draft published to the live website.");
    } catch (caught) {
      setSaveState("error");
      setError(caught instanceof Error ? caught.message : "Publish failed.");
    }
  }

  async function discardDraft() {
    if (!window.confirm("Discard the homepage draft and return to the live version?")) return;

    setSaveState("saving");
    setNotice("");
    setError("");

    try {
      await Promise.all(
        homepageResources.map(async (resource) => {
          const response = await fetch(`/api/admin/${resource}?action=discard`, { method: "POST" });
          const result = (await response.json().catch(() => null)) as { items?: JsonRecord[]; source?: ContentSource | "draft"; message?: string; error?: string } | null;

          if (!response.ok || !result?.items) {
            throw new Error(result?.error ?? `${resource} draft could not be discarded.`);
          }

          setData((current) => ({ ...current, [resource]: result.items ?? current[resource] }));
          setResourceStates((current) => ({
            ...current,
            [resource]: { ...current[resource], source: result.source ?? "supabase", configured: result.source !== "json", hasDraft: false, message: result.message },
          }));
        }),
      );
      setDirtyResources(new Set());
      setSaveState("idle");
      setNotice("Draft discarded. You are viewing the live homepage content.");
    } catch (caught) {
      setSaveState("error");
      setError(caught instanceof Error ? caught.message : "Discard failed.");
    }
  }

  async function uploadImage(resource: EditableResourceKey, path: Array<string | number>, file: File | null) {
    if (!file) return;
    const key = pathKey(resource, path);
    setUploadingKey(key);
    setError("");
    setNotice("");

    try {
      if (!["image/jpeg", "image/jpg", "image/png", "image/webp"].includes(file.type)) {
        throw new Error("Use a JPG, PNG or WebP image.");
      }

      const uploadFile = await compressImage(file);
      if (uploadFile.size > 5 * 1024 * 1024) {
        throw new Error("Image is too large after compression. Maximum size is 5 MB.");
      }

      const formData = new FormData();
      formData.append("file", uploadFile);

      const response = await fetch("/api/upload", { method: "POST", body: formData });
      const result = (await response.json().catch(() => null)) as UploadResponse | null;
      const uploadedUrl = result?.url ?? result?.publicUrl;

      if (!response.ok || !result?.success || !uploadedUrl) {
        throw new Error(result?.error ?? "Upload failed.");
      }

      updateResourcePath(resource, path, uploadedUrl);
      setNotice("Image added to the draft preview.");
    } catch (caught) {
      setSaveState("error");
      setError(caught instanceof Error ? caught.message : "Image upload failed.");
    } finally {
      setUploadingKey(null);
    }
  }

  function restoreSnapshot(snapshot: HistorySnapshot) {
    setData(snapshotData(snapshot.data));
    setDirtyResources(new Set(snapshot.dirtyResources));
    setEditingKey(null);
    setSelectedButtonId(null);
    editSession.current = null;
    setSaveState("idle");
    setNotice("");
    setError("");
  }

  function undo() {
    const previous = past[past.length - 1];
    if (!previous) return;
    const now = currentSnapshot();
    setPast((current) => current.slice(0, -1));
    setFuture((current) => [now, ...current].slice(0, 60));
    restoreSnapshot(previous);
  }

  function redo() {
    const next = future[0];
    if (!next) return;
    setPast((current) => [...current, currentSnapshot()].slice(-60));
    setFuture((current) => current.slice(1));
    restoreSnapshot(next);
  }

  function beginTextEdit(resource: EditableResourceKey, path: Array<string | number>, value: string) {
    const key = pathKey(resource, path);
    if (editSession.current?.key !== key) {
      editSession.current = { key, value, data: snapshotData(data), dirtyResources: Array.from(dirtyResources) };
    }
    setEditingKey(key);
  }

  function commitTextEdit(resource: EditableResourceKey, path: Array<string | number>, next: string) {
    const key = pathKey(resource, path);
    const session = editSession.current;
    const changed = session?.key === key ? next !== session.value : true;

    if (session?.key === key) {
      if (changed) pushHistory({ data: snapshotData(session.data), dirtyResources: session.dirtyResources });
      editSession.current = null;
    }

    setEditingKey(null);
    if (changed) updateResourcePath(resource, path, next, { recordHistory: false });
  }

  function cancelTextEdit() {
    const session = editSession.current;
    if (!session) return;
    restoreSnapshot(session);
  }

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      const modifier = event.metaKey || event.ctrlKey;
      if (!modifier) return;

      if (event.key.toLowerCase() === "s") {
        event.preventDefault();
        if (hasDirtyChanges && saveState !== "saving") void saveDraft();
      }

      if (event.key.toLowerCase() === "z" && !event.shiftKey) {
        event.preventDefault();
        undo();
      }

      if (event.key.toLowerCase() === "y" || (event.key.toLowerCase() === "z" && event.shiftKey)) {
        event.preventDefault();
        redo();
      }
    }

    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  });

  useEffect(() => {
    if (!hasDirtyChanges || editingKey || saveState === "saving" || !draftReady) return;
    const timer = window.setTimeout(() => {
      void saveDraft({ silent: true });
    }, 1800);

    return () => window.clearTimeout(timer);
  });

  function renderEditableText(resource: EditableResourceKey, path: Array<string | number>, value: string) {
    const key = pathKey(resource, path);
    const active = editingKey === key;

    return (
      <span className="group/editor-text relative inline rounded-[6px] outline-none ring-[#b07e33]/0 transition duration-150 hover:bg-white/25 hover:ring-1 hover:ring-[#b07e33]/30">
        <span
          contentEditable={active}
          suppressContentEditableWarning
          tabIndex={0}
          onClick={(event) => {
            if (active) return;
            beginTextEdit(resource, path, value);
            window.requestAnimationFrame(() => event.currentTarget.focus());
          }}
          onInput={(event) => updateResourcePath(resource, path, event.currentTarget.textContent ?? "", { recordHistory: false })}
          onBlur={(event) => {
            const next = event.currentTarget.textContent ?? "";
            commitTextEdit(resource, path, next);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              event.currentTarget.blur();
            }
            if (event.key === "Escape") {
              event.preventDefault();
              cancelTextEdit();
            }
          }}
          className={active ? "cursor-text rounded-[6px] bg-white/90 px-1 shadow-[0_0_0_3px_rgba(176,126,51,0.18)] outline-none" : "cursor-text outline-none focus-visible:rounded-[6px] focus-visible:bg-white/35 focus-visible:ring-1 focus-visible:ring-[#b07e33]/35"}
          title="Click to edit"
        >
          {value}
        </span>
      </span>
    );
  }

  function renderEditableButton(config: EditableButtonConfig) {
    const labelKey = pathKey(config.resource, config.labelPath);
    const hrefKey = pathKey(config.resource, config.hrefPath);
    const isEditing = editingKey === labelKey || editingKey === hrefKey;
    const isSelected = selectedButtonId === config.id || isEditing;
    const variantClass =
      config.variant === "whatsapp"
        ? "gap-2 border border-[rgba(8,27,45,0.18)] bg-white text-[var(--cf-navy)] shadow-sm hover:border-[rgba(37,211,102,0.35)] hover:bg-[rgba(37,211,102,0.08)]"
        : config.variant === "secondary"
          ? "border border-[rgba(8,27,45,0.15)] bg-white text-[var(--cf-navy)] shadow-sm"
          : config.variant === "ghost"
            ? "border border-white/30 bg-transparent text-white hover:bg-white/10"
            : config.variant === "link"
              ? "h-auto rounded-none bg-transparent px-0 text-current shadow-none"
              : "bg-[var(--cf-cherry)] text-white shadow-[0_14px_30px_rgba(138,15,46,0.22)] hover:bg-[var(--cf-cherry-2)]";

    return (
      <span
        className="group/editor-button relative inline-flex"
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            setSelectedButtonId(null);
            cancelTextEdit();
          }
        }}
      >
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            setSelectedButtonId((current) => (current === config.id ? null : config.id));
          }}
          aria-haspopup="dialog"
          aria-expanded={isSelected}
          className={`inline-flex h-12 items-center justify-center rounded-[14px] px-6 text-sm font-bold transition duration-150 hover:-translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b07e33]/45 ${isSelected ? "ring-2 ring-[#b07e33]/35" : ""} ${variantClass} ${config.className}`}
        >
          {config.icon}
          <span>{config.label}</span>
        </button>
        <span className={`absolute left-0 top-[calc(100%+0.45rem)] z-50 min-w-72 origin-top-left rounded-2xl border border-[#E6D6BD]/90 bg-white/96 p-3 text-sm opacity-0 shadow-2xl shadow-[#061A17]/18 backdrop-blur transition duration-150 ${isSelected ? "pointer-events-auto scale-100 opacity-100" : "pointer-events-none scale-[0.98] group-hover/editor-button:pointer-events-auto group-hover/editor-button:scale-100 group-hover/editor-button:opacity-100"}`}>
          <label className="block text-xs font-black uppercase tracking-[0.08em] text-[#746754]">
            Text
            <input
              value={config.label}
              onFocus={() => beginTextEdit(config.resource, config.labelPath, config.label)}
              onBlur={(event) => commitTextEdit(config.resource, config.labelPath, event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.currentTarget.blur();
                if (event.key === "Escape") cancelTextEdit();
              }}
              onChange={(event) => updateResourcePath(config.resource, config.labelPath, event.target.value, { recordHistory: false })}
              className="mt-2 min-h-10 w-full rounded-xl border border-[#E6D6BD] bg-[#fbf6ee] px-3 text-sm font-semibold text-[#14241F] outline-none transition focus:border-[#b07e33] focus:bg-white focus:ring-3 focus:ring-[#b07e33]/12"
            />
          </label>
          <label className="mt-3 block text-xs font-black uppercase tracking-[0.08em] text-[#746754]">
            Destination
            <input
              value={config.href}
              onFocus={() => beginTextEdit(config.resource, config.hrefPath, config.href)}
              onBlur={(event) => commitTextEdit(config.resource, config.hrefPath, event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.currentTarget.blur();
                if (event.key === "Escape") cancelTextEdit();
              }}
              onChange={(event) => updateResourcePath(config.resource, config.hrefPath, event.target.value, { recordHistory: false })}
              className="mt-2 min-h-10 w-full rounded-xl border border-[#E6D6BD] bg-[#fbf6ee] px-3 text-sm font-semibold text-[#14241F] outline-none transition focus:border-[#b07e33] focus:bg-white focus:ring-3 focus:ring-[#b07e33]/12"
            />
          </label>
          <a href={config.href} target="_blank" rel="noreferrer" className="mt-3 inline-flex rounded-full px-1 text-xs font-black text-[#8A0F2E] outline-none transition hover:text-[#5f0920] focus-visible:ring-2 focus-visible:ring-[#b07e33]/35">
            Open in new tab
          </a>
        </span>
        {isEditing ? <span className="sr-only">Editing button</span> : null}
      </span>
    );
  }

  function renderEditableImage(config: EditableImageConfig) {
    const { resource, path, value, label, children } = config;
    const key = pathKey(resource, path);
    const inputId = `image-${key}`.replace(/[^a-zA-Z0-9_-]/g, "-");

    return (
      <div
        className="group/editor-image relative h-full min-h-[inherit]"
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          void uploadImage(resource, path, event.dataTransfer.files?.[0] ?? null);
        }}
      >
        {children}
        <div className="absolute inset-0 z-40 hidden place-items-center bg-black/42 p-4 text-white backdrop-blur-[2px] group-hover/editor-image:grid">
          <div className="rounded-2xl border border-white/18 bg-[#061A17]/88 p-4 text-center shadow-2xl">
            <p className="text-sm font-black">{label}</p>
            <p className="mt-1 text-xs text-white/72">Drop an image here or replace it.</p>
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              <input
                ref={(node) => {
                  fileInputs.current[key] = node;
                }}
                id={inputId}
                type="file"
                accept="image/jpeg,image/jpg,image/png,image/webp"
                onChange={(event) => {
                  void uploadImage(resource, path, event.target.files?.[0] ?? null);
                  event.currentTarget.value = "";
                }}
                className="sr-only"
              />
              <button type="button" onClick={() => fileInputs.current[key]?.click()} className="rounded-full bg-white px-4 py-2 text-xs font-black text-[#061A17] outline-none transition hover:bg-[#f5ecdc] focus-visible:ring-2 focus-visible:ring-white/70">
                {uploadingKey === key ? "Uploading..." : "Replace"}
              </button>
              <button type="button" onClick={() => updateResourcePath(resource, path, "")} disabled={!value} className="rounded-full border border-white/30 px-4 py-2 text-xs font-black text-white outline-none transition hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-white/50 disabled:opacity-45">
                Remove
              </button>
              {value ? (
                <a href={value} target="_blank" rel="noreferrer" className="rounded-full border border-white/30 px-4 py-2 text-xs font-black text-white outline-none transition hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-white/50">
                  Preview
                </a>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    );
  }

  function sectionAction(actions: EditableSectionActions | undefined, type: "up" | "down" | "hide" | "delete" | "duplicate") {
    if (!actions) return;
    const items = data[actions.resource];
    const current = items[actions.index];
    if (!current) return;

    if (type === "hide" || type === "delete") {
      updateResourcePath(actions.resource, [actions.index, "visible"], false);
      return;
    }

    if (type === "duplicate") {
      const clone = structuredClone(current) as JsonRecord;
      const suffix = copySuffix(items);
      if (typeof clone.id === "string") clone.id = `${clone.id}-copy-${suffix}`;
      if (typeof clone.slug === "string") clone.slug = `${clone.slug}-copy-${suffix}`;
      const next = [...items.slice(0, actions.index + 1), clone, ...items.slice(actions.index + 1)];
      pushHistory(currentSnapshot());
      setData((currentData) => ({ ...currentData, [actions.resource]: next }));
      markDirty(actions.resource);
      return;
    }

    const target = actions.index + (type === "up" ? -1 : 1);
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    const [moved] = next.splice(actions.index, 1);
    next.splice(target, 0, moved);
    pushHistory(currentSnapshot());
    setData((currentData) => ({ ...currentData, [actions.resource]: next.map((item, index) => ({ ...item, order: index + 1 })) }));
    markDirty(actions.resource);
  }

  function reorderSection(from: EditableSectionActions | undefined, to: EditableSectionActions | undefined) {
    if (!from || !to || from.resource !== to.resource || from.index === to.index) return;
    const items = data[from.resource];
    const next = [...items];
    const [moved] = next.splice(from.index, 1);
    if (!moved) return;

    next.splice(to.index, 0, moved);
    pushHistory(currentSnapshot());
    setData((currentData) => ({ ...currentData, [from.resource]: next.map((item, index) => ({ ...item, order: index + 1 })) }));
    markDirty(from.resource);
  }

  function revealHomepageSection(index: number) {
    updateResourcePath("homepage-sections", [index, "visible"], true);
  }

  function blockAction(actions: EditableBlockActions | undefined, type: "up" | "down" | "hide" | "delete" | "duplicate" | "add") {
    if (!actions) return;

    const sourceArray = getValueAtPath(data[actions.resource], actions.arrayPath);
    if (!Array.isArray(sourceArray)) return;

    const current = sourceArray[actions.index];
    if (!current || !isPlainRecord(current)) return;

    if (type === "add" && actions.resource === "service-groups") {
      editor.addService(actions.arrayPath[0] as number | undefined);
      return;
    }

    if (type === "hide" || type === "delete") {
      updateResourcePath(actions.resource, [...actions.arrayPath, actions.index, "visible"], false);
      return;
    }

    const next = [...sourceArray] as JsonRecord[];

    if (type === "duplicate" || type === "add") {
      const clone = structuredClone(current) as JsonRecord;
      const suffix = copySuffix(next);
      if (typeof clone.id === "string") clone.id = `${clone.id}-copy-${suffix}`;
      if (typeof clone.slug === "string") clone.slug = `${clone.slug}-copy-${suffix}`;
      next.splice(actions.index + 1, 0, clone);
    } else {
      const target = actions.index + (type === "up" ? -1 : 1);
      if (target < 0 || target >= next.length) return;
      const [moved] = next.splice(actions.index, 1);
      next.splice(target, 0, moved);
    }

    pushHistory(currentSnapshot());
    const ordered = next.map((item, index) => ({ ...item, order: index + 1 }));
    if (actions.arrayPath.length) {
      updateResourcePath(actions.resource, actions.arrayPath, ordered, { recordHistory: false });
    } else {
      setData((current) => ({ ...current, [actions.resource]: ordered }));
      markDirty(actions.resource);
    }
  }

  const editor: VisualEditorAdapter = {
    addService(groupIndex) {
      const groups = data["service-groups"];
      const service = { id: crypto.randomUUID(), title: "New service", description: "Describe the service", visible: true };
      if (groupIndex === undefined) {
        const group = { ...service, title: "New section", description: "Describe the section", order: groups.length + 1, services: [] };
        pushHistory(currentSnapshot());
        setData((current) => ({ ...current, "service-groups": [...groups, group] }));
        markDirty("service-groups");
      } else {
        const services = groups[groupIndex].services as JsonRecord[];
        updateResourcePath("service-groups", [groupIndex, "services"], [...services, { ...service, order: services.length + 1 }]);
      }
    },
    section: (id, label, children, actions) => (
      <section
        className={`group/editor-section relative transition-shadow ${selectedSectionId === id ? "shadow-[inset_0_0_0_1px_rgba(176,126,51,0.38)]" : ""}`}
        data-editor-section={id}
        onClickCapture={() => setSelectedSectionId(id)}
        onDragOver={(event) => {
          if (!actions || !draggedSection.current) return;
          event.preventDefault();
        }}
        onDrop={(event) => {
          event.preventDefault();
          reorderSection(draggedSection.current ?? undefined, actions);
          draggedSection.current = null;
        }}
      >
        <div className={`pointer-events-none absolute left-3 top-3 z-50 rounded-full border border-[#E6D6BD]/80 bg-white/92 px-2 py-1 opacity-0 shadow-xl shadow-[#061A17]/10 backdrop-blur transition duration-150 group-hover/editor-section:opacity-100 ${selectedSectionId === id ? "opacity-100" : ""}`}>
          <div className="pointer-events-auto flex items-center gap-1 text-xs font-black text-[#0a2a24]">
            <button
              type="button"
              draggable={Boolean(actions)}
              onDragStart={() => {
                draggedSection.current = actions ?? null;
              }}
              onDragEnd={() => {
                draggedSection.current = null;
              }}
              className="grid h-7 w-7 cursor-grab place-items-center rounded-full text-[#746754] outline-none transition hover:bg-[#f5ecdc] focus-visible:ring-2 focus-visible:ring-[#b07e33]/35 active:cursor-grabbing"
              title="Drag"
            >
              ⋮⋮
            </button>
            <span className="px-2">{label}</span>
            <button type="button" className="grid h-7 w-7 place-items-center rounded-full outline-none transition hover:bg-[#f5ecdc] focus-visible:ring-2 focus-visible:ring-[#b07e33]/35" title="Edit" aria-label={`Edit ${label}`}>✎</button>
            <button type="button" onClick={() => sectionAction(actions, "up")} className="grid h-7 w-7 place-items-center rounded-full outline-none transition hover:bg-[#f5ecdc] focus-visible:ring-2 focus-visible:ring-[#b07e33]/35" title="Move up" aria-label={`Move ${label} up`}>↑</button>
            <button type="button" onClick={() => sectionAction(actions, "down")} className="grid h-7 w-7 place-items-center rounded-full outline-none transition hover:bg-[#f5ecdc] focus-visible:ring-2 focus-visible:ring-[#b07e33]/35" title="Move down" aria-label={`Move ${label} down`}>↓</button>
            <button type="button" onClick={() => sectionAction(actions, "hide")} className="grid h-7 w-7 place-items-center rounded-full outline-none transition hover:bg-[#f5ecdc] focus-visible:ring-2 focus-visible:ring-[#b07e33]/35" title="Hide" aria-label={`Hide ${label}`}>👁</button>
            <button type="button" onClick={() => sectionAction(actions, "duplicate")} className="grid h-7 w-7 place-items-center rounded-full outline-none transition hover:bg-[#f5ecdc] focus-visible:ring-2 focus-visible:ring-[#b07e33]/35" title="Duplicate" aria-label={`Duplicate ${label}`}>⧉</button>
            <button type="button" onClick={() => sectionAction(actions, "delete")} className="grid h-7 w-7 place-items-center rounded-full outline-none transition hover:bg-red-50 hover:text-red-800 focus-visible:ring-2 focus-visible:ring-red-200" title="Delete" aria-label={`Delete ${label}`}>×</button>
          </div>
        </div>
        {children}
      </section>
    ),
    block: (label, children, actions) => (
      <div className="group/editor-block relative">
        <div className="pointer-events-none absolute right-2 top-2 z-40 rounded-full border border-[#E6D6BD]/75 bg-white/92 px-1.5 py-1 opacity-0 shadow-lg shadow-[#061A17]/10 backdrop-blur transition duration-150 group-hover/editor-block:opacity-100">
          <div className="pointer-events-auto flex items-center gap-0.5 text-[11px] font-black text-[#0a2a24]">
            <span className="px-2">{label}</span>
            <button type="button" onClick={() => blockAction(actions, "add")} className="grid h-6 w-6 place-items-center rounded-full outline-none transition hover:bg-[#f5ecdc] focus-visible:ring-2 focus-visible:ring-[#b07e33]/35" title="Add block" aria-label={`Add ${label}`}>+</button>
            <button type="button" onClick={() => blockAction(actions, "up")} className="grid h-6 w-6 place-items-center rounded-full outline-none transition hover:bg-[#f5ecdc] focus-visible:ring-2 focus-visible:ring-[#b07e33]/35" title="Move up" aria-label={`Move ${label} up`}>↑</button>
            <button type="button" onClick={() => blockAction(actions, "down")} className="grid h-6 w-6 place-items-center rounded-full outline-none transition hover:bg-[#f5ecdc] focus-visible:ring-2 focus-visible:ring-[#b07e33]/35" title="Move down" aria-label={`Move ${label} down`}>↓</button>
            <button type="button" onClick={() => blockAction(actions, "duplicate")} className="grid h-6 w-6 place-items-center rounded-full outline-none transition hover:bg-[#f5ecdc] focus-visible:ring-2 focus-visible:ring-[#b07e33]/35" title="Duplicate" aria-label={`Duplicate ${label}`}>⧉</button>
            <button type="button" onClick={() => blockAction(actions, "hide")} className="grid h-6 w-6 place-items-center rounded-full outline-none transition hover:bg-red-50 hover:text-red-800 focus-visible:ring-2 focus-visible:ring-red-200" title="Remove" aria-label={`Remove ${label}`}>×</button>
          </div>
        </div>
        {children}
      </div>
    ),
    text: renderEditableText,
    button: renderEditableButton,
    image: renderEditableImage,
  };

  async function logout() {
    await fetch("/api/admin/logout", { method: "POST" });
    window.location.reload();
  }

  return (
    <main className="min-h-screen bg-[#e8ddcb] text-[#14241F]">
      <div className="grid min-h-screen lg:grid-cols-[11rem_1fr]">
        <aside className="border-r border-[#d9c7a8] bg-[#061A17] p-2 text-white lg:sticky lg:top-0 lg:h-screen">
          <button type="button" onClick={() => setView("home")} className="mb-3 flex w-full items-center gap-2 rounded-xl px-2 py-2 text-left outline-none transition hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-[#b07e33]/45">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#b07e33] text-xs font-black text-white">CF</span>
            <span>
              <b className="block text-xs">Care & Flair</b>
              <small className="text-[11px] text-[#E6D6BD]">Editor</small>
            </span>
          </button>
          <nav className="grid gap-1" aria-label="Admin pages">
            {sidebarItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setView(item.id)}
                className={`rounded-lg px-2.5 py-2 text-left text-xs font-bold outline-none transition focus-visible:ring-2 focus-visible:ring-[#b07e33]/45 ${view === item.id ? "bg-white text-[#061A17]" : "text-[#E6D6BD] hover:bg-white/10 hover:text-white"}`}
              >
                {item.label}
              </button>
            ))}
          </nav>
          {view === "home" ? (
            <div className="mt-4 border-t border-white/10 pt-3">
              <div className="mb-2 flex items-center justify-between px-1">
                <p className="text-[10px] font-black uppercase tracking-[0.14em] text-[#E6D6BD]">Sections</p>
                <button
                  type="button"
                  onClick={() => hiddenHomepageSections[0] && revealHomepageSection(hiddenHomepageSections[0].index)}
                  disabled={hiddenHomepageSections.length === 0}
                  className="rounded-full border border-white/15 px-2 py-1 text-[10px] font-black text-white outline-none transition hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-[#b07e33]/45 disabled:opacity-35"
                >
                  Add
                </button>
              </div>
              <div className="grid gap-1">
                {homepageSectionList.map(({ section, index, label }) => {
                  const actions = { resource: "homepage-sections" as const, index };
                  return (
                    <div
                      key={section.id}
                      draggable
                      onDragStart={() => {
                        draggedSection.current = actions;
                      }}
                      onDragOver={(event) => event.preventDefault()}
                      onDrop={(event) => {
                        event.preventDefault();
                        reorderSection(draggedSection.current ?? undefined, actions);
                        draggedSection.current = null;
                      }}
                      className={`flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-bold transition ${selectedSectionId === section.id ? "bg-white text-[#061A17]" : "text-[#E6D6BD] hover:bg-white/10"} ${section.visible === false ? "opacity-55" : ""}`}
                    >
                      <span className="cursor-grab text-white/45">⋮⋮</span>
                      <button type="button" onClick={() => setSelectedSectionId(section.id)} className="min-w-0 flex-1 truncate rounded text-left outline-none focus-visible:ring-2 focus-visible:ring-[#b07e33]/45">
                        {label}
                      </button>
                      <button
                        type="button"
                        onClick={() => updateResourcePath("homepage-sections", [index, "visible"], section.visible === false)}
                        className="grid h-6 w-6 place-items-center rounded-full outline-none transition hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-[#b07e33]/45"
                        title={section.visible === false ? "Show" : "Hide"}
                      >
                        {section.visible === false ? "+" : "−"}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
          <button type="button" onClick={() => void logout()} className="mt-4 w-full rounded-full border border-white/20 px-3 py-2 text-xs font-bold text-white outline-none transition hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-[#b07e33]/45">
            Logout
          </button>
        </aside>

        <section className="min-w-0">
          <div className="sticky top-0 z-[90] border-b border-[#d9c7a8] bg-[#fbf6ee]/94 px-3 py-2 shadow-sm backdrop-blur">
            <div className="flex flex-col gap-2 xl:flex-row xl:items-center xl:justify-between">
              <div className="flex items-center gap-3">
                <p className="text-xs font-black text-[#0a2a24]">{view === "home" ? "Home" : sidebarItems.find((item) => item.id === view)?.label}</p>
                <span className={`rounded-full px-2.5 py-1 text-[11px] font-black ${saveState === "saving" ? "bg-[#f5ecdc] text-[#746754]" : hasDirtyChanges ? "bg-[#fff4d7] text-[#7a560f]" : saveState === "error" ? "bg-red-50 text-red-900" : "bg-emerald-50 text-emerald-950"}`}>
                  {statusText}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={undo} disabled={!canUndo} className="rounded-full border border-[#d9c7a8] bg-white px-3 py-1.5 text-xs font-black text-[#0a2a24] outline-none transition hover:border-[#b07e33]/55 focus-visible:ring-2 focus-visible:ring-[#b07e33]/35 disabled:cursor-not-allowed disabled:opacity-45">
                  Undo
                </button>
                <button type="button" onClick={redo} disabled={!canRedo} className="rounded-full border border-[#d9c7a8] bg-white px-3 py-1.5 text-xs font-black text-[#0a2a24] outline-none transition hover:border-[#b07e33]/55 focus-visible:ring-2 focus-visible:ring-[#b07e33]/35 disabled:cursor-not-allowed disabled:opacity-45">
                  Redo
                </button>
                {(["desktop", "tablet", "mobile"] as const).map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setDevice(item)}
                    className={`rounded-full px-3 py-1.5 text-xs font-black capitalize outline-none transition focus-visible:ring-2 focus-visible:ring-[#b07e33]/35 ${device === item ? "bg-[#0a2a24] text-white" : "border border-[#d9c7a8] bg-white text-[#0a2a24] hover:border-[#b07e33]/55"}`}
                  >
                    {item}
                  </button>
                ))}
                <button type="button" onClick={() => setNotice("You are already previewing the draft in this canvas.")} className="rounded-full border border-[#d9c7a8] bg-white px-3 py-1.5 text-xs font-black text-[#0a2a24] outline-none transition hover:border-[#b07e33]/55 focus-visible:ring-2 focus-visible:ring-[#b07e33]/35">
                  Preview
                </button>
                <button type="button" onClick={() => void saveDraft()} disabled={!hasDirtyChanges || saveState === "saving"} className="rounded-full bg-[#0a2a24] px-3 py-1.5 text-xs font-black text-white outline-none transition hover:bg-[#123c34] focus-visible:ring-2 focus-visible:ring-[#b07e33]/45 disabled:cursor-not-allowed disabled:bg-[#746754]">
                  {saveState === "saving" ? "Saving..." : saveState === "saved" && !hasDirtyChanges ? "Saved" : "Save Draft"}
                </button>
                <button type="button" onClick={() => void publishDraft()} disabled={hasDirtyChanges || !hasExistingDraft || saveState === "saving"} className="rounded-full bg-[#b07e33] px-3 py-1.5 text-xs font-black text-white outline-none transition hover:bg-[#9b6d29] focus-visible:ring-2 focus-visible:ring-[#b07e33]/45 disabled:cursor-not-allowed disabled:bg-[#746754]">
                  Publish
                </button>
                <button type="button" onClick={() => void discardDraft()} disabled={saveState === "saving" || (!hasExistingDraft && !hasDirtyChanges)} className="rounded-full border border-red-200 bg-white px-3 py-1.5 text-xs font-black text-red-900 outline-none transition hover:bg-red-50 focus-visible:ring-2 focus-visible:ring-red-200 disabled:cursor-not-allowed disabled:opacity-45">
                  Discard
                </button>
              </div>
            </div>
            {notice ? <p className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-950">{notice}</p> : null}
            {error ? <p className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-bold text-red-950">{error}</p> : null}
          </div>

          {view === "quote-requests" ? (
            <div className="mx-auto max-w-7xl p-4 sm:p-6">
              <AdminQuoteRequests />
            </div>
          ) : null}

          {view === "home" ? (
            <div className="overflow-auto p-2 sm:p-3">
              <div className={`mx-auto overflow-hidden rounded-[18px] bg-[var(--cf-ivory)] shadow-2xl shadow-[#061A17]/18 transition-all duration-300 ${deviceClass}`}>
                <div className="min-h-screen overflow-x-clip bg-[var(--cf-ivory)] pb-16 text-[var(--cf-text)] sm:pb-0">
                  <Header content={content} editor={editor} />
                  <main>
                    <ApprovedHomePage content={content} editor={editor} />
                  </main>
                  <div className="fixed inset-x-0 bottom-0 z-40 border-t border-white/30 bg-[var(--cf-navy)]/96 p-3 shadow-[0_-16px_38px_rgba(6,29,51,0.22)] backdrop-blur sm:hidden">
                    <div className="grid grid-cols-2 gap-2">
                      {editor.button({
                        id: "mobile-whatsapp",
                        resource: "site-settings",
                        label: content.siteSettings.headerWhatsappLabel ?? "WhatsApp",
                        href: whatsappHref,
                        labelPath: [0, "headerWhatsappLabel"],
                        hrefPath: [0, "headerWhatsappHref"],
                        className: "w-full",
                        variant: "whatsapp",
                      })}
                      {quoteCtaIndex >= 0
                        ? editor.button({ id: quoteCta.id, resource: "cta-mappings", label: quoteCta.label, href: quoteCta.href, labelPath: [quoteCtaIndex, "label"], hrefPath: [quoteCtaIndex, "href"], className: "w-full", variant: "primary" })
                        : null}
                    </div>
                  </div>
                  <Footer content={content} editor={editor} />
                </div>
              </div>
            </div>
          ) : null}

          {view !== "home" && view !== "quote-requests" ? (
            <div className="grid min-h-[60vh] place-items-center p-6">
              <div className="max-w-lg rounded-3xl border border-[#d9c7a8] bg-white p-8 text-center shadow-sm">
                <p className="text-xs font-black uppercase tracking-[0.14em] text-[#b07e33]">Later phase</p>
                <h1 className="mt-3 font-serif text-4xl font-semibold text-[#0a2a24]">{sidebarItems.find((item) => item.id === view)?.label}</h1>
                <p className="mt-3 text-sm leading-6 text-[#746754]">Homepage visual editing is Phase 1. This page will be wired after approval.</p>
              </div>
            </div>
          ) : null}
        </section>
      </div>
    </main>
  );
}
