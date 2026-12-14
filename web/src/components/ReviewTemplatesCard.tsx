import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BookText, Copy, Plus, Save, Sparkles, Trash2, Volume2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge, Button, Card, Field, Input, Modal, Select, Textarea, cx, errorText, useToast } from "./ui";
import { api, del, post, put } from "../lib/api";
import { useAuth } from "../lib/auth";
import { tr } from "../lib/i18n";

export interface ReviewReplyTemplateItem {
  id: string;
  name: string;
  category: string;
  language: string;
  tone: string;
  body: string;
  isDefault: boolean;
  usageCount: number;
}

interface BrandVoiceConfig {
  defaultLanguage: string;
  defaultTone: string;
  signature: string;
  escalationPhone: string;
  includeEmojis: boolean;
  forbiddenPhrases: string[];
  customInstructions: string;
}

interface TemplatesPayload {
  templates: ReviewReplyTemplateItem[];
  brandVoice: BrandVoiceConfig;
  variables: { key: string; description: string }[];
  starterCount: number;
}

const CATEGORY_LABELS: Record<string, string> = {
  POSITIVE_5STAR: "5★ Praise",
  POSITIVE_4STAR: "4★ Appreciation",
  NEUTRAL_3STAR: "3★ Follow-Up",
  NEGATIVE_APOLOGY: "1–2★ Apology",
  NO_TEXT_RATING: "Star-Only",
  CUSTOM: "Custom",
};

export function ReviewTemplatesCard() {
  const qc = useQueryClient();
  const toast = useToast();
  const { can } = useAuth();
  const canManage = can("workspace.marketing.manage");

  const [tab, setTab] = useState<"templates" | "voice">("templates");
  const [langFilter, setLangFilter] = useState<string>("");
  const [creating, setCreating] = useState(false);

  // Create form state
  const [name, setName] = useState("");
  const [category, setCategory] = useState("POSITIVE_5STAR");
  const [language, setLanguage] = useState("hinglish");
  const [tone, setTone] = useState("friendly");
  const [body, setBody] = useState("");

  // Brand voice form state
  const [voiceForm, setVoiceForm] = useState<BrandVoiceConfig>({
    defaultLanguage: "hinglish",
    defaultTone: "friendly",
    signature: "",
    escalationPhone: "",
    includeEmojis: true,
    forbiddenPhrases: [],
    customInstructions: "",
  });
  const [forbiddenText, setForbiddenText] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["ai-reviews-templates"],
    queryFn: () => api<TemplatesPayload>("/ai/reviews/templates"),
  });

  useEffect(() => {
    if (data?.brandVoice) {
      setVoiceForm(data.brandVoice);
      setForbiddenText(data.brandVoice.forbiddenPhrases.join(", "));
    }
  }, [data?.brandVoice]);

  const refresh = () => qc.invalidateQueries({ queryKey: ["ai-reviews-templates"] });

  const seed = useMutation({
    mutationFn: () => post<{ added: number; total: number }>("/ai/reviews/templates/seed", {}),
    onSuccess: (r) => {
      toast(r.added ? tr("Added {n} starter templates", { n: r.added }) : tr("All starter templates are already in your library"));
      refresh();
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const create = useMutation({
    mutationFn: () => post("/ai/reviews/templates", { name: name.trim(), category, language, tone, body: body.trim() }),
    onSuccess: () => {
      toast(tr("Reply template saved"));
      setCreating(false);
      setName("");
      setBody("");
      refresh();
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const remove = useMutation({
    mutationFn: (id: string) => del(`/ai/reviews/templates/${id}`),
    onSuccess: () => {
      toast(tr("Template removed"));
      refresh();
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const saveVoice = useMutation({
    mutationFn: () =>
      put("/ai/reviews/brand-voice", {
        ...voiceForm,
        forbiddenPhrases: forbiddenText
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      }),
    onSuccess: () => {
      toast(tr("Brand voice saved"));
      refresh();
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const filteredTemplates = (data?.templates ?? []).filter((t) => (!langFilter ? true : t.language === langFilter));

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
            <BookText className="size-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">{tr("Reply Templates & Brand Voice Library")}</h2>
            <p className="text-xs text-slate-500">
              {tr("Multilingual Hinglish, Hindi & English templates with {{variables}} and workspace tone guardrails")}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setTab("templates")}
            className={cx("rounded-lg px-3 py-1.5", tab === "templates" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600")}
          >
            {tr("Templates")} ({data?.templates.length ?? 0})
          </button>
          <button
            type="button"
            onClick={() => setTab("voice")}
            className={cx("flex items-center gap-1 rounded-lg px-3 py-1.5", tab === "voice" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600")}
          >
            <Volume2 className="size-3.5" /> {tr("Brand Voice")}
          </button>
        </div>
      </div>

      {tab === "templates" ? (
        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1">
              {[
                ["", tr("All languages")],
                ["hinglish", "Hinglish"],
                ["hindi", "हिन्दी"],
                ["english", "English"],
              ].map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setLangFilter(k)}
                  className={cx(
                    "rounded-full border px-3 py-1 text-xs font-semibold",
                    langFilter === k ? "border-brand-600 bg-brand-50 text-brand-700" : "border-slate-200 text-slate-600 hover:bg-slate-50",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
            {canManage && (
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" loading={seed.isPending} onClick={() => seed.mutate()}>
                  <Sparkles className="size-3.5" /> {tr("Load starter kit")}
                </Button>
                <Button size="sm" onClick={() => setCreating(true)}>
                  <Plus className="size-3.5" /> {tr("New template")}
                </Button>
              </div>
            )}
          </div>

          {isLoading ? (
            <p className="text-xs text-slate-500">{tr("Loading templates...")}</p>
          ) : filteredTemplates.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 p-5 text-center">
              <p className="text-sm font-semibold text-slate-700">{tr("No templates in this view yet")}</p>
              <p className="mt-1 text-xs text-slate-500">
                {tr("Load our 9 curated Hinglish, Hindi & English starter templates or create your own.")}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {filteredTemplates.map((tpl) => (
                <div key={tpl.id} className="flex flex-col justify-between rounded-2xl border border-slate-200 p-3.5">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-slate-900">{tpl.name}</p>
                        <div className="mt-1 flex flex-wrap gap-1">
                          <Badge color="brand">{CATEGORY_LABELS[tpl.category] ?? tpl.category}</Badge>
                          <Badge color="slate">{tpl.language}</Badge>
                          <Badge color="slate">{tpl.tone}</Badge>
                          {tpl.usageCount > 0 && <span className="text-[11px] text-slate-400">· used {tpl.usageCount}×</span>}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(tpl.body);
                            toast(tr("Template copied"));
                          }}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                          title={tr("Copy template")}
                        >
                          <Copy className="size-3.5" />
                        </button>
                        {canManage && (
                          <button
                            type="button"
                            onClick={() => remove.mutate(tpl.id)}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-red-600"
                            title={tr("Delete")}
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="mt-2.5 line-clamp-3 text-xs leading-relaxed text-slate-600">{tpl.body}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <form
          className="mt-4 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            saveVoice.mutate();
          }}
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label={tr("Default reply language")}>
              <Select
                disabled={!canManage}
                value={voiceForm.defaultLanguage}
                onChange={(e) => setVoiceForm({ ...voiceForm, defaultLanguage: e.target.value })}
              >
                <option value="hinglish">Hinglish</option>
                <option value="hindi">हिन्दी (Hindi)</option>
                <option value="english">English</option>
              </Select>
            </Field>
            <Field label={tr("Default tone")}>
              <Select
                disabled={!canManage}
                value={voiceForm.defaultTone}
                onChange={(e) => setVoiceForm({ ...voiceForm, defaultTone: e.target.value })}
              >
                <option value="friendly">Friendly & Warm</option>
                <option value="professional">Professional</option>
                <option value="concise">Concise</option>
              </Select>
            </Field>
            <Field label={tr("Reply signature (auto-appended)")}>
              <Input
                disabled={!canManage}
                value={voiceForm.signature}
                onChange={(e) => setVoiceForm({ ...voiceForm, signature: e.target.value })}
                placeholder="e.g. Team Sharma Electronics"
              />
            </Field>
            <Field label={tr("Escalation contact phone")}>
              <Input
                disabled={!canManage}
                value={voiceForm.escalationPhone}
                onChange={(e) => setVoiceForm({ ...voiceForm, escalationPhone: e.target.value })}
                placeholder="+91 98765 43210"
              />
            </Field>
          </div>

          <Field label={tr("Words to avoid (comma-separated)")}>
            <Input
              disabled={!canManage}
              value={forbiddenText}
              onChange={(e) => setForbiddenText(e.target.value)}
              placeholder="e.g. cheap, sorry for inconvenience"
            />
          </Field>

          <Field label={tr("Custom brand voice guidelines")}>
            <Textarea
              disabled={!canManage}
              value={voiceForm.customInstructions}
              onChange={(e) => setVoiceForm({ ...voiceForm, customInstructions: e.target.value })}
              placeholder="Always thank repeat customers warmly and invite unhappy reviewers to call the store manager directly."
            />
          </Field>

          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              disabled={!canManage}
              checked={voiceForm.includeEmojis}
              onChange={(e) => setVoiceForm({ ...voiceForm, includeEmojis: e.target.checked })}
              className="size-4 rounded border-slate-300 text-brand-600"
            />
            {tr("Allow warm emojis (🙏 😊) in template replies")}
          </label>

          {canManage && (
            <Button type="submit" size="sm" loading={saveVoice.isPending}>
              <Save className="size-3.5" /> {tr("Save brand voice")}
            </Button>
          )}
        </form>
      )}

      {creating && (
        <Modal open onClose={() => setCreating(false)} title={tr("New review reply template")}>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              create.mutate();
            }}
          >
            <Field label={tr("Template name")}>
              <Input required autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. 5-Star Festival Thanks" />
            </Field>
            <div className="grid grid-cols-3 gap-2">
              <Field label={tr("Category")}>
                <Select value={category} onChange={(e) => setCategory(e.target.value)}>
                  {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label={tr("Language")}>
                <Select value={language} onChange={(e) => setLanguage(e.target.value)}>
                  <option value="hinglish">Hinglish</option>
                  <option value="hindi">हिन्दी</option>
                  <option value="english">English</option>
                </Select>
              </Field>
              <Field label={tr("Tone")}>
                <Select value={tone} onChange={(e) => setTone(e.target.value)}>
                  <option value="friendly">Friendly</option>
                  <option value="professional">Professional</option>
                  <option value="concise">Concise</option>
                </Select>
              </Field>
            </div>
            <Field label={tr("Reply body")}>
              <Textarea
                required
                minLength={10}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Namaste {{customer_name}} ji! {{business_name}} par {{rating}}★ review ke liye dhanyavaad."
                className="min-h-24"
              />
            </Field>
            <div className="flex flex-wrap gap-1.5">
              {(data?.variables ?? []).map((v) => (
                <button
                  key={v.key}
                  type="button"
                  onClick={() => setBody((prev) => `${prev}${prev && !prev.endsWith(" ") ? " " : ""}${v.key}`)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-mono text-slate-700 hover:bg-slate-100"
                  title={v.description}
                >
                  + {v.key}
                </button>
              ))}
            </div>
            <Button type="submit" className="w-full" loading={create.isPending}>
              {tr("Save template")}
            </Button>
          </form>
        </Modal>
      )}
    </Card>
  );
}
