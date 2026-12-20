import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen, Download, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Modal,
  Select,
  Spinner,
  StatCard,
  Textarea,
  Toggle,
  errorText,
  useToast,
} from "./ui";
import { api, del, post, apiFetch } from "../lib/api";
import { dateIN } from "../lib/format";

type KbCategory =
  | "GETTING_STARTED"
  | "GBP_LOCAL_SEO"
  | "REVIEWS"
  | "CONTENT_SOCIAL"
  | "WHATSAPP_CRM"
  | "BILLING_PLANS";

interface KbArticle {
  slug: string;
  title: string;
  category: KbCategory;
  summary: string;
  body: string;
  steps: string[];
  tags: string[];
  published: boolean;
  helpfulCount: number;
  notHelpfulCount: number;
  updatedAt: string;
}

interface AdminKbResponse {
  articles: KbArticle[];
  categories: { id: KbCategory; label: string; count: number }[];
  summary: {
    totalArticles: number;
    publishedArticles: number;
    draftArticles: number;
    totalWalkthroughs: number;
    totalHelpfulVotes: number;
    totalNotHelpfulVotes: number;
    helpfulnessRatePct: number;
  };
}

const EMPTY_FORM = {
  slug: "",
  title: "",
  category: "GETTING_STARTED" as KbCategory,
  summary: "",
  body: "",
  stepsText: "",
  tagsText: "",
  published: true,
};

export function AdminKnowledgeBaseCard() {
  const qc = useQueryClient();
  const toast = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);

  const kbQ = useQuery({
    queryKey: ["admin-kb"],
    queryFn: () => api<AdminKbResponse>("/admin/kb"),
  });

  function openCreate() {
    setForm(EMPTY_FORM);
    setModalOpen(true);
  }

  function openEdit(a: KbArticle) {
    setForm({
      slug: a.slug,
      title: a.title,
      category: a.category,
      summary: a.summary,
      body: a.body,
      stepsText: a.steps.join("\n"),
      tagsText: a.tags.join(", "),
      published: a.published,
    });
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await post("/admin/kb/articles", {
        slug: form.slug.trim().toLowerCase(),
        title: form.title.trim(),
        category: form.category,
        summary: form.summary.trim(),
        body: form.body.trim(),
        steps: form.stepsText
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean),
        tags: form.tagsText
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
        published: form.published,
      });
      toast("Knowledge base article saved");
      setModalOpen(false);
      await qc.invalidateQueries({ queryKey: ["admin-kb"] });
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(slug: string) {
    try {
      await del(`/admin/kb/articles/${encodeURIComponent(slug)}`);
      toast("Article deleted");
      await qc.invalidateQueries({ queryKey: ["admin-kb"] });
    } catch (err) {
      toast(errorText(err), "error");
    }
  }

  async function handleTogglePublish(a: KbArticle) {
    try {
      await post("/admin/kb/articles", {
        slug: a.slug,
        title: a.title,
        category: a.category,
        summary: a.summary,
        body: a.body,
        steps: a.steps,
        tags: a.tags,
        published: !a.published,
      });
      toast(!a.published ? "Article published" : "Moved to draft");
      await qc.invalidateQueries({ queryKey: ["admin-kb"] });
    } catch (err) {
      toast(errorText(err), "error");
    }
  }

  async function handleExportCsv() {
    setExporting(true);
    try {
      const res = await apiFetch("/api/admin/kb/export", { credentials: "include" });
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "depioro-knowledge-base.csv";
      a.click();
      URL.revokeObjectURL(url);
      toast("Knowledge base CSV exported");
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setExporting(false);
    }
  }

  if (kbQ.isLoading) return <Spinner />;
  const data = kbQ.data;
  const articles = data?.articles ?? [];
  const summary = data?.summary;
  const categories = data?.categories ?? [];
  const labelByCat = new Map(categories.map((c) => [c.id, c.label]));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Knowledge Base & Guides</h1>
          <p className="text-sm text-slate-500">
            Manage in-app help articles, publish drafts, monitor helpfulness votes, and export CSV snapshots.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="secondary" loading={exporting} onClick={handleExportCsv}>
            <Download className="size-4" /> Export CSV
          </Button>
          <Button size="sm" onClick={openCreate}>
            <Plus className="size-4" /> New Article
          </Button>
        </div>
      </div>

      {summary && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Total Articles" value={String(summary.totalArticles)} hint={`${summary.publishedArticles} published · ${summary.draftArticles} drafts`} tone="brand" />
          <StatCard label="Guided Walkthroughs" value={String(summary.totalWalkthroughs)} hint="Active onboarding checklists" />
          <StatCard label="Helpful Votes" value={String(summary.totalHelpfulVotes)} hint={`${summary.totalNotHelpfulVotes} not helpful`} tone="got" />
          <StatCard label="Helpfulness Rate" value={`${summary.helpfulnessRatePct}%`} hint="Customer satisfaction ratio" />
        </div>
      )}

      <Card className="p-5">
        {articles.length === 0 ? (
          <EmptyState
            icon={<BookOpen className="size-6" />}
            title="No knowledge base articles"
            text="Create your first help article to guide customers inside the app."
            action={
              <Button onClick={openCreate}>
                <Plus className="size-4" /> Create Article
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-xs uppercase text-slate-400">
                  <th className="py-2 pr-3">Article</th>
                  <th className="py-2 pr-3">Category</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Helpful</th>
                  <th className="py-2 pr-3">Updated</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {articles.map((a) => (
                  <tr key={a.slug}>
                    <td className="py-3 pr-3">
                      <p className="font-semibold text-slate-900">{a.title}</p>
                      <p className="font-mono text-[11px] text-slate-400">{a.slug}</p>
                    </td>
                    <td className="py-3 pr-3 text-xs text-slate-600">
                      <Badge color="gray">{labelByCat.get(a.category) ?? a.category}</Badge>
                    </td>
                    <td className="py-3 pr-3">
                      <button type="button" onClick={() => handleTogglePublish(a)}>
                        <Badge color={a.published ? "green" : "amber"}>
                          {a.published ? "Published" : "Draft"}
                        </Badge>
                      </button>
                    </td>
                    <td className="py-3 pr-3 text-xs font-semibold text-slate-700">
                      {a.helpfulCount} / {a.helpfulCount + a.notHelpfulCount}
                    </td>
                    <td className="py-3 pr-3 text-xs text-slate-500">{dateIN(a.updatedAt)}</td>
                    <td className="py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Button size="sm" variant="ghost" onClick={() => openEdit(a)}>
                          <Pencil className="size-3.5" />
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => handleDelete(a.slug)}>
                          <Trash2 className="size-3.5 text-red-500" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Save Knowledge Base Article" wide>
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Slug * (lowercase-with-hyphens)">
              <Input
                required
                value={form.slug}
                onChange={(e) => setForm({ ...form, slug: e.target.value })}
                placeholder="setup-whatsapp-templates"
              />
            </Field>
            <Field label="Category *">
              <Select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value as KbCategory })}
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="Title *">
            <Input
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="How to configure WhatsApp follow-up templates"
            />
          </Field>
          <Field label="Summary">
            <Input
              value={form.summary}
              onChange={(e) => setForm({ ...form, summary: e.target.value })}
              placeholder="Short 1-line summary shown in the article list"
            />
          </Field>
          <Field label="Body *">
            <Textarea
              required
              value={form.body}
              onChange={(e) => setForm({ ...form, body: e.target.value })}
              placeholder="Full explanation and best practices..."
              className="min-h-28"
            />
          </Field>
          <Field label="Steps (one per line)">
            <Textarea
              value={form.stepsText}
              onChange={(e) => setForm({ ...form, stepsText: e.target.value })}
              placeholder={"Open WhatsApp CRM\nClick New Template\nSave and test"}
              className="min-h-24"
            />
          </Field>
          <Field label="Tags (comma-separated)">
            <Input
              value={form.tagsText}
              onChange={(e) => setForm({ ...form, tagsText: e.target.value })}
              placeholder="whatsapp, templates, followup"
            />
          </Field>
          <div className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3">
            <span className="text-sm font-medium text-slate-700">Published (visible to customers)</span>
            <Toggle checked={form.published} onChange={(v) => setForm({ ...form, published: v })} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Save Article
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
