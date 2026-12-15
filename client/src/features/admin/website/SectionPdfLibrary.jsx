
import { useMemo, useRef, useState } from "react";
import { useApiData } from "../../../hooks/useApiData";
import { fileUrl } from "../../../services/apiBase";
import {
  fetchContent,
  publishContent,
  removeContent,
  saveContent,
  unpublishContent,
  uploadWebsiteFile,
} from "../../../services/websiteApi";
import { SECTIONS, sectionByKey, sectionLabel, subsectionLabel, toDocumentItem } from "../../public-website/sectionDocuments";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  FolderOpen,
  GraduationCap,
  Pencil,
  Plus,
  Save,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";

const FALLBACK_ORDER = 1000;

const toRow = (item) => ({
  ...toDocumentItem(item),
  status: item.status,
  raw: item,
});

const formatSize = (bytes) => {
  if (!bytes) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const emptyForm = (sectionKey = SECTIONS[0].key) => ({
  section: sectionKey,
  subsection: sectionByKey(sectionKey)?.subsections[0]?.key ?? "general",
  title: "",
  programme: "",
  year: "",
  faculty: "",
  description: "",
  order: "",
  status: "Published",
  file: null,
  url: "",
});

export default function SectionPdfLibrary() {
  const { data, loading, error, reload } = useApiData(() => fetchContent("document"));
  const items = useMemo(() => (data?.items ?? []).map(toRow), [data]);

  const [activeSection, setActiveSection] = useState(SECTIONS[0].key);
  const [subsectionFilter, setSubsectionFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [search, setSearch] = useState("");

  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(() => emptyForm());
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState("");
  const fileInputRef = useRef(null);

  const section = sectionByKey(activeSection) ?? SECTIONS[0];

  const counts = useMemo(() => {
    const map = new Map(SECTIONS.map((entry) => [entry.key, 0]));
    for (const item of items) map.set(item.section, (map.get(item.section) ?? 0) + 1);
    return map;
  }, [items]);

  const rows = useMemo(
    () =>
      items
        .filter((item) => item.section === activeSection)
        .filter((item) => subsectionFilter === "All" || item.subsection === subsectionFilter)
        .filter((item) => statusFilter === "All" || item.status === statusFilter)
        .filter((item) => {
          const term = search.trim().toLowerCase();
          if (!term) return true;
          return [item.label, item.programme, item.description]
            .filter(Boolean)
            .some((value) => String(value).toLowerCase().includes(term));
        })
        .sort((a, b) => (a.order ?? FALLBACK_ORDER) - (b.order ?? FALLBACK_ORDER)
          || String(a.label).localeCompare(String(b.label))),
    [items, activeSection, subsectionFilter, statusFilter, search],
  );

  const showMessage = (message) => {
    setToast(message);
    window.setTimeout(() => setToast(""), 3500);
  };

  const chooseSection = (key) => {
    setActiveSection(key);
    setSubsectionFilter("All");
  };

  const openAdd = () => {
    setEditing(null);
    setForm(emptyForm(activeSection));
    setShowModal(true);
  };

  const openEdit = (row) => {
    setEditing(row);
    setForm({
      section: row.section || activeSection,
      subsection: row.subsection || "general",
      title: row.label || "",
      programme: row.programme || "",
      year: row.year || "",
      faculty: row.faculty || "",
      description: row.description || "",
      order: row.order && row.order !== FALLBACK_ORDER ? String(row.order) : "",
      status: row.status === "published" ? "Published" : "Draft",
      file: null,
      url: row.url || "",
    });
    setShowModal(true);
  };

  const changeSection = (event) => {
    const key = event.target.value;
    setForm((current) => ({
      ...current,
      section: key,
      subsection: sectionByKey(key)?.subsections[0]?.key ?? "general",
    }));
  };

  const chooseFile = (event) => {
    const file = event.target.files?.[0] ?? null;
    setForm((current) => ({
      ...current,
      file,
      title: current.title.trim() || (file ? file.name.replace(/\.[^.]+$/, "") : ""),
    }));
  };

  const submit = async (event) => {
    event.preventDefault();
    if (saving) return;

    const current = editing?.raw;
    const title = form.title.trim();
    if (!title) {
      alert("Enter a label for the document.");
      return;
    }

    setSaving(true);
    try {
      let attachment = current?.attachments?.[0] ?? null;
      if (form.file) {
        const saved = await uploadWebsiteFile(form.file);
        attachment = { name: saved.name, url: saved.url, mimeType: saved.mimeType, sizeBytes: saved.sizeBytes };
      }
      if (!attachment && form.url.trim()) {
        attachment = { name: title, url: form.url.trim(), mimeType: "application/pdf" };
      }
      if (!attachment) {
        alert("Choose a PDF file or paste an existing link.");
        return;
      }

      const meta = { ...(current?.meta ?? {}), section: form.section, subsection: form.subsection };
      if (form.programme.trim()) meta.programme = form.programme.trim();
      else delete meta.programme;
      if (form.section === "syllabus" && form.year) meta.year = form.year;
      else delete meta.year;
      if (form.section === "syllabus" && form.faculty.trim()) meta.faculty = form.faculty.trim();
      else delete meta.faculty;
      if (form.order.trim()) meta.order = form.order.trim();
      else delete meta.order;

      await saveContent({
        id: editing?.id,
        type: "document",
        current,
        fields: {
          title,
          summary: form.description.trim(),
          category: sectionLabel(form.section),
          attachments: [attachment],
          meta,
        },
        want: form.status === "Published" ? "published" : "draft",
      });

      setShowModal(false);
      showMessage(editing ? "Document updated" : "Document added");
      reload();
    } catch (err) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (row) => {
    try {
      if (row.status === "published") await unpublishContent(row.id);
      else await publishContent(row.id);
      reload();
    } catch (err) {
      alert(err.message);
    }
  };

  const remove = async (row) => {
    if (!window.confirm(`Delete "${row.label}"? This cannot be undone.`)) return;
    try {
      await removeContent(row.raw);
      reload();
    } catch (err) {
      alert(err.message);
    }
  };

  return (
    <div className="min-h-screen w-full space-y-6 pb-8">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl bg-gradient-to-r from-[#142B50] via-[#243E65] to-[#7D0015] p-6 text-white shadow-lg md:flex-row md:items-center">
        <div>
          <div className="mb-3 flex items-center gap-2 text-sm text-white/70">
            <GraduationCap size={18} />
            EROMZA ICMS / Website Admin
          </div>
          <h1 className="text-2xl font-bold md:text-3xl">Section PDF Library</h1>
          <p className="mt-2 max-w-2xl text-sm text-white/75">
            Put a PDF under the exact public section where visitors should find it. Uploaded
            files appear on the matching page and download from there.
          </p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="flex shrink-0 items-center justify-center gap-2 rounded-xl bg-white px-5 py-3 font-semibold text-[#142B50] shadow transition hover:bg-gray-100"
        >
          <Plus size={19} />
          Upload PDF
        </button>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[280px_1fr]">
        {/* Sections rail */}
        <aside className="h-fit rounded-2xl border border-gray-100 bg-white p-3 shadow-sm">
          <p className="px-3 pb-2 pt-1 text-xs font-semibold uppercase tracking-wide text-gray-400">
            Sections
          </p>
          <ul className="space-y-1">
            {SECTIONS.map((entry) => (
              <li key={entry.key}>
                <button
                  type="button"
                  onClick={() => chooseSection(entry.key)}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-sm transition ${
                    activeSection === entry.key
                      ? "bg-[#142B50] font-semibold text-white"
                      : "text-gray-600 hover:bg-gray-50"
                  }`}
                >
                  <span className="truncate">{entry.label}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs ${
                      activeSection === entry.key ? "bg-white/20 text-white" : "bg-gray-100 text-gray-500"
                    }`}
                  >
                    {counts.get(entry.key) ?? 0}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </aside>

        {/* Documents */}
        <section className="space-y-4">
          <div className="flex flex-col gap-3 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm lg:flex-row lg:items-center">
            <div>
              <h2 className="font-bold text-[#142B50]">{section.label}</h2>
              <p className="mt-1 text-xs text-gray-400">
                Public page: {section.route}
              </p>
            </div>

            <div className="flex flex-1 flex-col gap-3 sm:flex-row lg:justify-end">
              <div className="relative flex-1 sm:max-w-xs">
                <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search documents..."
                  className="w-full rounded-xl border border-gray-200 py-2.5 pl-10 pr-4 text-sm outline-none transition focus:border-[#A00018]"
                />
              </div>

              <select
                value={subsectionFilter}
                onChange={(event) => setSubsectionFilter(event.target.value)}
                className="rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-[#A00018]"
              >
                <option value="All">All sub-sections</option>
                {section.subsections.map((subsection) => (
                  <option key={subsection.key} value={subsection.key}>{subsection.label}</option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
                className="rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-[#A00018]"
              >
                <option value="All">All statuses</option>
                <option value="published">Published</option>
                <option value="draft">Draft</option>
              </select>
            </div>
          </div>

          {loading && <p className="rounded-2xl bg-white p-6 text-sm text-gray-500 shadow-sm">Loading documents…</p>}
          {error && (
            <p className="flex items-center gap-2 rounded-2xl bg-red-50 p-4 text-sm text-red-700">
              <AlertCircle size={18} /> Could not load documents. {error.message}
            </p>
          )}

          {!loading && !error && rows.length === 0 && (
            <div className="rounded-2xl border border-dashed border-gray-200 bg-white p-10 text-center shadow-sm">
              <FolderOpen size={34} className="mx-auto text-gray-300" />
              <h3 className="mt-3 font-semibold text-[#142B50]">No documents in this section yet</h3>
              <p className="mt-1 text-sm text-gray-500">Upload a PDF and choose its section and sub-section.</p>
              <button
                type="button"
                onClick={openAdd}
                className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#A00018] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#7D0015]"
              >
                <Upload size={17} /> Upload PDF
              </button>
            </div>
          )}

          {!loading && !error && rows.length > 0 && (
            <div className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-left text-sm">
                  <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                    <tr>
                      <th className="px-4 py-3">Document</th>
                      <th className="px-4 py-3">Sub-section</th>
                      <th className="px-4 py-3">Programme</th>
                      <th className="px-4 py-3">Size</th>
                      <th className="px-4 py-3">Order</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {rows.map((row) => (
                      <tr key={row.id} className="hover:bg-gray-50/70">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <FileText size={16} className="shrink-0 text-[#A00018]" />
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-[#142B50]">{row.label}</p>
                              {row.description && (
                                <p className="truncate text-xs text-gray-400">{row.description}</p>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-gray-600">
                          {subsectionLabel(row.section, row.subsection) || "—"}
                        </td>
                        <td className="px-4 py-3 text-gray-600">{row.programme || "—"}</td>
                        <td className="px-4 py-3 text-gray-600">{formatSize(row.sizeBytes)}</td>
                        <td className="px-4 py-3 text-gray-600">
                          {row.order && row.order !== FALLBACK_ORDER ? row.order : "—"}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                              row.status === "published"
                                ? "bg-green-50 text-green-700"
                                : "bg-amber-50 text-amber-700"
                            }`}
                          >
                            {row.status === "published" ? "Published" : "Draft"}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1">
                            <a
                              href={fileUrl(row.url)}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Open document"
                              className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 hover:text-[#142B50]"
                            >
                              <ExternalLink size={16} />
                            </a>
                            <a
                              href={fileUrl(row.url)}
                              download
                              title="Download"
                              className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 hover:text-[#142B50]"
                            >
                              <Download size={16} />
                            </a>
                            <button
                              type="button"
                              onClick={() => openEdit(row)}
                              title="Edit"
                              className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 hover:text-[#142B50]"
                            >
                              <Pencil size={16} />
                            </button>
                            <button
                              type="button"
                              onClick={() => toggleStatus(row)}
                              title={row.status === "published" ? "Unpublish" : "Publish"}
                              className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 hover:text-[#142B50]"
                            >
                              {row.status === "published" ? <CheckCircle2 size={16} /> : <Upload size={16} />}
                            </button>
                            <button
                              type="button"
                              onClick={() => remove(row)}
                              title="Delete"
                              className="rounded-lg p-2 text-red-500 hover:bg-red-50"
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Upload / edit dialog */}
      {showModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={submit}
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-2xl"
          >
            <div className="flex items-start justify-between border-b border-gray-100 p-5">
              <div>
                <h2 className="text-xl font-bold text-[#142B50]">
                  {editing ? "Edit document" : "Upload PDF"}
                </h2>
                <p className="mt-1 text-xs text-gray-400">
                  The file will appear on the chosen public section.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="rounded-lg p-2 text-gray-500 hover:bg-gray-100"
              >
                <X size={20} />
              </button>
            </div>

            <div className="space-y-4 p-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className="block text-sm font-semibold text-gray-700">
                  Section
                  <select
                    value={form.section}
                    onChange={changeSection}
                    className="mt-1 w-full rounded-xl border border-gray-200 bg-white p-3 font-normal outline-none focus:border-[#A00018]"
                  >
                    {SECTIONS.map((entry) => (
                      <option key={entry.key} value={entry.key}>{entry.label}</option>
                    ))}
                  </select>
                </label>

                <label className="block text-sm font-semibold text-gray-700">
                  Sub-section
                  <select
                    value={form.subsection}
                    onChange={(event) => setForm({ ...form, subsection: event.target.value })}
                    className="mt-1 w-full rounded-xl border border-gray-200 bg-white p-3 font-normal outline-none focus:border-[#A00018]"
                  >
                    {(sectionByKey(form.section)?.subsections ?? []).map((subsection) => (
                      <option key={subsection.key} value={subsection.key}>{subsection.label}</option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="block text-sm font-semibold text-gray-700">
                Label
                <input
                  type="text"
                  value={form.title}
                  onChange={(event) => setForm({ ...form, title: event.target.value })}
                  placeholder="e.g. B.A. Examination Handbook 2026"
                  className="mt-1 w-full rounded-xl border border-gray-200 p-3 font-normal outline-none focus:border-[#A00018]"
                />
              </label>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className="block text-sm font-semibold text-gray-700">
                  Programme / course <span className="font-normal text-gray-400">(optional)</span>
                  <input
                    type="text"
                    value={form.programme}
                    onChange={(event) => setForm({ ...form, programme: event.target.value })}
                    placeholder="e.g. B.A."
                    className="mt-1 w-full rounded-xl border border-gray-200 p-3 font-normal outline-none focus:border-[#A00018]"
                  />
                </label>

                <label className="block text-sm font-semibold text-gray-700">
                  Display order <span className="font-normal text-gray-400">(optional)</span>
                  <input
                    type="number"
                    min="0"
                    value={form.order}
                    onChange={(event) => setForm({ ...form, order: event.target.value })}
                    placeholder="Lower shows first"
                    className="mt-1 w-full rounded-xl border border-gray-200 p-3 font-normal outline-none focus:border-[#A00018]"
                  />
                </label>
              </div>

              {form.section === "syllabus" && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block text-sm font-semibold text-gray-700">
                    Year <span className="font-normal text-gray-400">(places it in the matching column)</span>
                    <select
                      value={form.year}
                      onChange={(event) => setForm({ ...form, year: event.target.value })}
                      className="mt-1 w-full rounded-xl border border-gray-200 bg-white p-3 font-normal outline-none focus:border-[#A00018]"
                    >
                      <option value="">Not year-specific</option>
                      <option value="fy">First Year</option>
                      <option value="sy">Second Year</option>
                      <option value="ty">Third Year</option>
                    </select>
                  </label>
                  <label className="block text-sm font-semibold text-gray-700">
                    Faculty / group <span className="font-normal text-gray-400">(the heading above the programme)</span>
                    <input
                      value={form.faculty}
                      onChange={(event) => setForm({ ...form, faculty: event.target.value })}
                      placeholder="Faculty of Arts"
                      className="mt-1 w-full rounded-xl border border-gray-200 p-3 font-normal outline-none focus:border-[#A00018]"
                    />
                  </label>
                </div>
              )}

              <label className="block text-sm font-semibold text-gray-700">
                Description <span className="font-normal text-gray-400">(optional)</span>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(event) => setForm({ ...form, description: event.target.value })}
                  placeholder="A short note shown next to the download link."
                  className="mt-1 w-full rounded-xl border border-gray-200 p-3 font-normal outline-none focus:border-[#A00018]"
                />
              </label>

              <div>
                <p className="mb-2 block text-sm font-semibold text-gray-700">File</p>
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className="cursor-pointer rounded-2xl border-2 border-dashed border-gray-300 bg-gray-50 px-5 py-7 text-center transition hover:border-[#A00018] hover:bg-red-50/30"
                >
                  <div className="mx-auto mb-2 w-fit rounded-full bg-red-50 p-3 text-[#A00018]">
                    <Upload size={22} />
                  </div>
                  <p className="text-sm font-semibold text-[#142B50]">
                    {form.file ? form.file.name : editing ? "Choose a new PDF to replace the current file" : "Click to choose a PDF"}
                  </p>
                  <p className="mt-1 text-xs text-gray-500">PDF only, up to 10 MB.</p>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,application/pdf"
                    onChange={chooseFile}
                    className="hidden"
                  />
                </div>
                {editing && (
                  <p className="mt-2 text-xs text-gray-400">
                    Leave the file empty to keep <span className="font-medium text-gray-600">{editing.label}</span>'s current file.
                  </p>
                )}
              </div>

              <label className="block text-sm font-semibold text-gray-700">
                Or link an existing PDF <span className="font-normal text-gray-400">(used when no file is chosen)</span>
                <input
                  type="url"
                  value={form.url}
                  onChange={(event) => setForm({ ...form, url: event.target.value })}
                  placeholder="https://..."
                  className="mt-1 w-full rounded-xl border border-gray-200 p-3 font-normal outline-none focus:border-[#A00018]"
                />
              </label>

              <label className="block text-sm font-semibold text-gray-700">
                Status
                <select
                  value={form.status}
                  onChange={(event) => setForm({ ...form, status: event.target.value })}
                  className="mt-1 w-full rounded-xl border border-gray-200 bg-white p-3 font-normal outline-none focus:border-[#A00018]"
                >
                  <option value="Published">Published (live on the website)</option>
                  <option value="Draft">Draft (not visible yet)</option>
                </select>
              </label>
            </div>

            <div className="flex items-center justify-end gap-3 border-t border-gray-100 p-5">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="rounded-xl border border-gray-200 px-5 py-2.5 text-sm font-semibold text-gray-600 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-xl bg-[#A00018] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#7D0015] disabled:opacity-60"
              >
                <Save size={17} />
                {saving ? "Saving…" : editing ? "Save changes" : "Upload and publish"}
              </button>
            </div>
          </form>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-6 right-6 z-[70] rounded-xl bg-[#142B50] px-5 py-3 text-sm font-medium text-white shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}
