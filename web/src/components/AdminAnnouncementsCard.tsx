import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Download, Megaphone, Pencil, Plus, Sparkles, Trash2 } from "lucide-react";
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
import { api, del, post, put, apiFetch } from "../lib/api";
import { dateIN } from "../lib/format";

type Severity = "INFO" | "SUCCESS" | "WARNING" | "CRITICAL";
type ChangelogType = "FEATURE" | "IMPROVEMENT" | "FIX" | "SECURITY";
type PlanCode = "FREE" | "STARTER" | "PROFESSIONAL" | "BUSINESS";

interface MaintenanceBanner {
  enabled: boolean;
  title: string;
  message: string;
  severity: "WARNING" | "CRITICAL";
  startsAt: string | null;
  endsAt: string | null;
  allowDismiss: boolean;
  updatedAt: string;
}

interface AnnouncementItem {
  id: string;
  title: string;
  message: string;
  severity: Severity;
  ctaLabel: string;
  ctaUrl: string;
  targetPlans: PlanCode[];
  dismissible: boolean;
  active: boolean;
  startsAt: string | null;
  endsAt: string | null;
  updatedAt: string;
}

interface ChangelogEntry {
  id: string;
  version: string;
  title: string;
  summary: string;
  type: ChangelogType;
  highlights: string[];
  published: boolean;
  publishedAt: string;
}

interface AdminAnnouncementsResponse {
  maintenance: MaintenanceBanner;
  announcements: AnnouncementItem[];
  changelog: ChangelogEntry[];
  summary: {
    activeAnnouncements: number;
    scheduledAnnouncements: number;
    totalAnnouncements: number;
    publishedChangelog: number;
    draftChangelog: number;
    maintenanceActive: boolean;
  };
}

const SEV_COLOR: Record<Severity, "blue" | "green" | "amber" | "red"> = {
  INFO: "blue",
  SUCCESS: "green",
  WARNING: "amber",
  CRITICAL: "red",
};

const EMPTY_ANN = {
  id: "",
  title: "",
  message: "",
  severity: "INFO" as Severity,
  ctaLabel: "",
  ctaUrl: "",
  targetPlans: [] as PlanCode[],
  dismissible: true,
  active: true,
};

const EMPTY_CL = {
  id: "",
  version: "",
  title: "",
  summary: "",
  type: "FEATURE" as ChangelogType,
  highlightsText: "",
  published: true,
};

const PLANS: PlanCode[] = ["FREE", "STARTER", "PROFESSIONAL", "BUSINESS"];

export function AdminAnnouncementsCard() {
  const qc = useQueryClient();
  const toast = useToast();

  const [maintDraft, setMaintDraft] = useState<MaintenanceBanner | null>(null);
  const [savingMaint, setSavingMaint] = useState(false);

  const [annOpen, setAnnOpen] = useState(false);
  const [annForm, setAnnForm] = useState(EMPTY_ANN);
  const [savingAnn, setSavingAnn] = useState(false);

  const [clOpen, setClOpen] = useState(false);
  const [clForm, setClForm] = useState(EMPTY_CL);
  const [savingCl, setSavingCl] = useState(false);
  const [exporting, setExporting] = useState(false);

  const storeQ = useQuery({
    queryKey: ["admin-announcements"],
    queryFn: () => api<AdminAnnouncementsResponse>("/admin/announcements"),
  });

  const data = storeQ.data;
  const maint = maintDraft ?? data?.maintenance;

  async function saveMaintenance(e: React.FormEvent) {
    e.preventDefault();
    if (!maint) return;
    setSavingMaint(true);
    try {
      await put("/admin/announcements/maintenance", maint);
      toast("Maintenance banner updated");
      setMaintDraft(null);
      await qc.invalidateQueries({ queryKey: ["admin-announcements"] });
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setSavingMaint(false);
    }
  }

  async function saveAnnouncement(e: React.FormEvent) {
    e.preventDefault();
    setSavingAnn(true);
    try {
      await post("/admin/announcements/items", {
        ...annForm,
        id: annForm.id.trim().toLowerCase(),
      });
      toast("Announcement saved");
      setAnnOpen(false);
      await qc.invalidateQueries({ queryKey: ["admin-announcements"] });
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setSavingAnn(false);
    }
  }

  async function deleteAnnouncement(id: string) {
    try {
      await del(`/admin/announcements/items/${encodeURIComponent(id)}`);
      toast("Announcement deleted");
      await qc.invalidateQueries({ queryKey: ["admin-announcements"] });
    } catch (err) {
      toast(errorText(err), "error");
    }
  }

  async function saveChangelog(e: React.FormEvent) {
    e.preventDefault();
    setSavingCl(true);
    try {
      await post("/admin/announcements/changelog", {
        id: clForm.id.trim().toLowerCase(),
        version: clForm.version.trim(),
        title: clForm.title.trim(),
        summary: clForm.summary.trim(),
        type: clForm.type,
        highlights: clForm.highlightsText
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean),
        published: clForm.published,
      });
      toast("Changelog entry saved");
      setClOpen(false);
      await qc.invalidateQueries({ queryKey: ["admin-announcements"] });
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setSavingCl(false);
    }
  }

  async function deleteChangelog(id: string) {
    try {
      await del(`/admin/announcements/changelog/${encodeURIComponent(id)}`);
      toast("Changelog entry deleted");
      await qc.invalidateQueries({ queryKey: ["admin-announcements"] });
    } catch (err) {
      toast(errorText(err), "error");
    }
  }

  async function handleExportCsv() {
    setExporting(true);
    try {
      const res = await apiFetch("/api/admin/announcements/export", { credentials: "include" });
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "depioro-announcements-changelog.csv";
      a.click();
      URL.revokeObjectURL(url);
      toast("Announcements & changelog CSV exported");
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setExporting(false);
    }
  }

  if (storeQ.isLoading || !data || !maint) return <Spinner />;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">
            Announcements, Maintenance & Changelog
          </h1>
          <p className="text-sm text-slate-500">
            Control site-wide maintenance banners, targeted in-app announcements, and customer release notes.
          </p>
        </div>
        <Button size="sm" variant="secondary" loading={exporting} onClick={handleExportCsv}>
          <Download className="size-4" /> Export CSV
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Maintenance Banner"
          value={data.summary.maintenanceActive ? "ACTIVE" : "OFF"}
          tone={data.summary.maintenanceActive ? "brand" : undefined}
        />
        <StatCard
          label="Active Announcements"
          value={String(data.summary.activeAnnouncements)}
          hint={`${data.summary.scheduledAnnouncements} scheduled · ${data.summary.totalAnnouncements} total`}
        />
        <StatCard
          label="Published Releases"
          value={String(data.summary.publishedChangelog)}
          hint={`${data.summary.draftChangelog} drafts`}
          tone="got"
        />
        <StatCard label="Last Banner Update" value={dateIN(maint.updatedAt)} />
      </div>

      {/* Maintenance Banner Editor */}
      <Card className="p-5">
        <div className="mb-3 flex items-center gap-2">
          <AlertTriangle className="size-4 text-amber-600" />
          <h2 className="font-bold text-slate-900">Global Maintenance Banner</h2>
        </div>
        <form onSubmit={saveMaintenance} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label="Banner Title">
              <Input
                value={maint.title}
                onChange={(e) => setMaintDraft({ ...maint, title: e.target.value })}
              />
            </Field>
            <Field label="Severity">
              <Select
                value={maint.severity}
                onChange={(e) =>
                  setMaintDraft({ ...maint, severity: e.target.value as "WARNING" | "CRITICAL" })
                }
              >
                <option value="WARNING">WARNING (Amber)</option>
                <option value="CRITICAL">CRITICAL (Red)</option>
              </Select>
            </Field>
            <div className="flex items-end gap-4 pb-2">
              <div className="flex items-center gap-2">
                <Toggle
                  checked={maint.enabled}
                  onChange={(v) => setMaintDraft({ ...maint, enabled: v })}
                />
                <span className="text-xs font-semibold text-slate-700">Enabled</span>
              </div>
              <div className="flex items-center gap-2">
                <Toggle
                  checked={maint.allowDismiss}
                  onChange={(v) => setMaintDraft({ ...maint, allowDismiss: v })}
                />
                <span className="text-xs font-semibold text-slate-700">Dismissible</span>
              </div>
            </div>
          </div>
          <Field label="Message">
            <Input
              value={maint.message}
              onChange={(e) => setMaintDraft({ ...maint, message: e.target.value })}
            />
          </Field>
          <div className="flex justify-end">
            <Button type="submit" size="sm" loading={savingMaint}>
              Save Maintenance Banner
            </Button>
          </div>
        </form>
      </Card>

      {/* Announcements List */}
      <Card className="p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Megaphone className="size-4 text-brand-600" />
            <h2 className="font-bold text-slate-900">In-App Announcements</h2>
          </div>
          <Button
            size="sm"
            onClick={() => {
              setAnnForm(EMPTY_ANN);
              setAnnOpen(true);
            }}
          >
            <Plus className="size-4" /> New Announcement
          </Button>
        </div>

        {data.announcements.length === 0 ? (
          <EmptyState icon={<Megaphone className="size-6" />} title="No announcements yet" />
        ) : (
          <div className="space-y-2.5">
            {data.announcements.map((a) => (
              <div
                key={a.id}
                className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-slate-200 p-4"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge color={SEV_COLOR[a.severity]}>{a.severity}</Badge>
                    <Badge color={a.active ? "green" : "gray"}>
                      {a.active ? "Active" : "Inactive"}
                    </Badge>
                    <span className="text-[11px] font-medium text-slate-500">
                      Plans: {a.targetPlans.length ? a.targetPlans.join(", ") : "All"}
                    </span>
                  </div>
                  <p className="mt-1.5 font-bold text-slate-900">{a.title}</p>
                  <p className="mt-0.5 text-xs text-slate-600">{a.message}</p>
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setAnnForm({
                        id: a.id,
                        title: a.title,
                        message: a.message,
                        severity: a.severity,
                        ctaLabel: a.ctaLabel,
                        ctaUrl: a.ctaUrl,
                        targetPlans: a.targetPlans,
                        dismissible: a.dismissible,
                        active: a.active,
                      });
                      setAnnOpen(true);
                    }}
                  >
                    <Pencil className="size-3.5" />
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => deleteAnnouncement(a.id)}>
                    <Trash2 className="size-3.5 text-red-500" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Changelog Entries */}
      <Card className="p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="size-4 text-brand-600" />
            <h2 className="font-bold text-slate-900">Product Changelog</h2>
          </div>
          <Button
            size="sm"
            onClick={() => {
              setClForm(EMPTY_CL);
              setClOpen(true);
            }}
          >
            <Plus className="size-4" /> New Release
          </Button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-xs uppercase text-slate-400">
                <th className="py-2 pr-3">Version</th>
                <th className="py-2 pr-3">Title</th>
                <th className="py-2 pr-3">Type</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Date</th>
                <th className="py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.changelog.map((c) => (
                <tr key={c.id}>
                  <td className="py-2.5 pr-3 font-mono text-xs font-bold">{c.version}</td>
                  <td className="py-2.5 pr-3 font-semibold text-slate-900">{c.title}</td>
                  <td className="py-2.5 pr-3">
                    <Badge color="brand">{c.type}</Badge>
                  </td>
                  <td className="py-2.5 pr-3">
                    <Badge color={c.published ? "green" : "amber"}>
                      {c.published ? "Published" : "Draft"}
                    </Badge>
                  </td>
                  <td className="py-2.5 pr-3 text-xs text-slate-500">{dateIN(c.publishedAt)}</td>
                  <td className="py-2.5 text-right">
                    <div className="inline-flex items-center gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setClForm({
                            id: c.id,
                            version: c.version,
                            title: c.title,
                            summary: c.summary,
                            type: c.type,
                            highlightsText: c.highlights.join("\n"),
                            published: c.published,
                          });
                          setClOpen(true);
                        }}
                      >
                        <Pencil className="size-3.5" />
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => deleteChangelog(c.id)}>
                        <Trash2 className="size-3.5 text-red-500" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Announcement Modal */}
      <Modal open={annOpen} onClose={() => setAnnOpen(false)} title="Save Announcement" wide>
        <form onSubmit={saveAnnouncement} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="ID * (lowercase-with-hyphens)">
              <Input
                required
                value={annForm.id}
                onChange={(e) => setAnnForm({ ...annForm, id: e.target.value })}
                placeholder="festive-release-banner"
              />
            </Field>
            <Field label="Severity">
              <Select
                value={annForm.severity}
                onChange={(e) => setAnnForm({ ...annForm, severity: e.target.value as Severity })}
              >
                <option value="INFO">INFO</option>
                <option value="SUCCESS">SUCCESS</option>
                <option value="WARNING">WARNING</option>
                <option value="CRITICAL">CRITICAL</option>
              </Select>
            </Field>
          </div>
          <Field label="Title *">
            <Input
              required
              value={annForm.title}
              onChange={(e) => setAnnForm({ ...annForm, title: e.target.value })}
            />
          </Field>
          <Field label="Message *">
            <Textarea
              required
              value={annForm.message}
              onChange={(e) => setAnnForm({ ...annForm, message: e.target.value })}
            />
          </Field>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="CTA Label">
              <Input
                value={annForm.ctaLabel}
                onChange={(e) => setAnnForm({ ...annForm, ctaLabel: e.target.value })}
                placeholder="Open Help Center"
              />
            </Field>
            <Field label="CTA URL (/path or https://...)">
              <Input
                value={annForm.ctaUrl}
                onChange={(e) => setAnnForm({ ...annForm, ctaUrl: e.target.value })}
                placeholder="/support"
              />
            </Field>
          </div>
          <Field label="Target Plans (leave empty for all plans)">
            <div className="flex flex-wrap gap-2">
              {PLANS.map((p) => {
                const selected = annForm.targetPlans.includes(p);
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() =>
                      setAnnForm({
                        ...annForm,
                        targetPlans: selected
                          ? annForm.targetPlans.filter((x) => x !== p)
                          : [...annForm.targetPlans, p],
                      })
                    }
                    className={
                      selected
                        ? "rounded-full bg-brand-600 px-3 py-1 text-xs font-semibold text-white"
                        : "rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600"
                    }
                  >
                    {p}
                  </button>
                );
              })}
            </div>
          </Field>
          <div className="flex items-center gap-6">
            <div className="flex items-center gap-2">
              <Toggle
                checked={annForm.active}
                onChange={(v) => setAnnForm({ ...annForm, active: v })}
              />
              <span className="text-sm font-medium">Active</span>
            </div>
            <div className="flex items-center gap-2">
              <Toggle
                checked={annForm.dismissible}
                onChange={(v) => setAnnForm({ ...annForm, dismissible: v })}
              />
              <span className="text-sm font-medium">Dismissible</span>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setAnnOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={savingAnn}>
              Save Announcement
            </Button>
          </div>
        </form>
      </Modal>

      {/* Changelog Modal */}
      <Modal open={clOpen} onClose={() => setClOpen(false)} title="Save Changelog Entry" wide>
        <form onSubmit={saveChangelog} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Field label="ID *">
              <Input
                required
                value={clForm.id}
                onChange={(e) => setClForm({ ...clForm, id: e.target.value })}
                placeholder="release-v2-15-9"
              />
            </Field>
            <Field label="Version *">
              <Input
                required
                value={clForm.version}
                onChange={(e) => setClForm({ ...clForm, version: e.target.value })}
                placeholder="v2.15.9"
              />
            </Field>
            <Field label="Type">
              <Select
                value={clForm.type}
                onChange={(e) => setClForm({ ...clForm, type: e.target.value as ChangelogType })}
              >
                <option value="FEATURE">FEATURE</option>
                <option value="IMPROVEMENT">IMPROVEMENT</option>
                <option value="FIX">FIX</option>
                <option value="SECURITY">SECURITY</option>
              </Select>
            </Field>
          </div>
          <Field label="Title *">
            <Input
              required
              value={clForm.title}
              onChange={(e) => setClForm({ ...clForm, title: e.target.value })}
            />
          </Field>
          <Field label="Summary *">
            <Textarea
              required
              value={clForm.summary}
              onChange={(e) => setClForm({ ...clForm, summary: e.target.value })}
            />
          </Field>
          <Field label="Highlights (one per line)">
            <Textarea
              value={clForm.highlightsText}
              onChange={(e) => setClForm({ ...clForm, highlightsText: e.target.value })}
              className="min-h-24"
            />
          </Field>
          <div className="flex items-center gap-2">
            <Toggle
              checked={clForm.published}
              onChange={(v) => setClForm({ ...clForm, published: v })}
            />
            <span className="text-sm font-medium">Published</span>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setClOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={savingCl}>
              Save Release
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
