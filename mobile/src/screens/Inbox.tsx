import { useCallback, useEffect, useState } from "react";
import { Linking, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import { useAuth, useNav } from "../context";
import { prettyPhone, rupees, timeAgo } from "../format";
import {
  buildWaUrl,
  createCrmLead,
  draftWhatsAppReply,
  fetchCrmBootstrap,
  fetchCrmLeadDetail,
  fetchWhatsAppInbox,
  fetchWhatsAppTemplates,
  formatIntentBadge,
  formatWindowBadge,
  logCrmLeadActivity,
  sendWhatsAppReply,
  simulateDemoWhatsAppInbound,
  updateCrmLeadStage,
  updateWhatsAppThreadStatus,
  type CrmActivityType,
  type CrmBootstrapResponse,
  type CrmLead,
  type CrmTemperature,
  type WaInboxSummary,
  type WaReplyLanguage,
  type WaTemplate,
  type WaThread,
  type WaThreadStatus,
} from "../inbox";
import { Badge, Button, C, Card, EmptyState, ErrorBox, Input, Loading, Segmented, Sheet, T, s, useToast } from "../ui";

function tempColors(temp: CrmTemperature): { color: string; bg: string } {
  if (temp === "HOT") return { color: "#b91c1c", bg: "#fee2e2" };
  if (temp === "WARM") return { color: "#b45309", bg: "#fef3c7" };
  return { color: "#1d4ed8", bg: "#eff6ff" };
}

export function InboxScreen({
  initialSection,
  initialThreadId,
  initialLeadId,
}: {
  initialSection?: "whatsapp" | "crm";
  initialThreadId?: string;
  initialLeadId?: string;
}) {
  const nav = useNav();
  const toast = useToast();
  const { can } = useAuth();
  const canManageMarketing = can("workspace.marketing.manage");
  const canWriteOps = can("workspace.operations.write");

  const [section, setSection] = useState<"whatsapp" | "crm">(
    initialSection ?? (initialLeadId ? "crm" : "whatsapp"),
  );

  // WhatsApp state
  const [waData, setWaData] = useState<WaInboxSummary | null>(null);
  const [waError, setWaError] = useState<string | null>(null);
  const [waLoading, setWaLoading] = useState(false);
  const [waFilter, setWaFilter] = useState<"ALL" | WaThreadStatus>("ALL");
  const [waQuery, setWaQuery] = useState("");
  const [templates, setTemplates] = useState<WaTemplate[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(initialThreadId ?? null);
  const [replyText, setReplyText] = useState("");
  const [replyLang, setReplyLang] = useState<WaReplyLanguage>("hinglish");
  const [draftBusy, setDraftBusy] = useState(false);
  const [sendBusy, setSendBusy] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);

  // CRM state
  const [crmData, setCrmData] = useState<CrmBootstrapResponse | null>(null);
  const [crmError, setCrmError] = useState<string | null>(null);
  const [crmLoading, setCrmLoading] = useState(false);
  const [crmTempFilter, setCrmTempFilter] = useState<"ALL" | CrmTemperature>("ALL");
  const [crmQuery, setCrmQuery] = useState("");
  const [activeLeadId, setActiveLeadId] = useState<string | null>(initialLeadId ?? null);
  const [leadDetail, setLeadDetail] = useState<CrmLead | null>(null);
  const [leadDetailLoading, setLeadDetailLoading] = useState(false);
  const [stageBusy, setStageBusy] = useState(false);

  // Log activity state
  const [actType, setActType] = useState<CrmActivityType>("NOTE");
  const [actTitle, setActTitle] = useState("");
  const [actBody, setActBody] = useState("");
  const [actBusy, setActBusy] = useState(false);

  // Quick-create lead sheet
  const [newLeadOpen, setNewLeadOpen] = useState(false);
  const [newLeadName, setNewLeadName] = useState("");
  const [newLeadPhone, setNewLeadPhone] = useState("");
  const [newLeadCompany, setNewLeadCompany] = useState("");
  const [newLeadValue, setNewLeadValue] = useState("");
  const [newLeadTemp, setNewLeadTemp] = useState<CrmTemperature>("WARM");
  const [newLeadBusy, setNewLeadBusy] = useState(false);

  const loadWhatsApp = useCallback(async () => {
    setWaLoading(true);
    setWaError(null);
    try {
      const [inbox, tplRes] = await Promise.all([
        fetchWhatsAppInbox(),
        fetchWhatsAppTemplates().catch(() => ({ templates: [] as WaTemplate[] })),
      ]);
      setWaData(inbox);
      setTemplates(tplRes.templates);
    } catch (e) {
      setWaError((e as Error).message);
    } finally {
      setWaLoading(false);
    }
  }, []);

  const loadCrm = useCallback(async () => {
    setCrmLoading(true);
    setCrmError(null);
    try {
      const data = await fetchCrmBootstrap();
      setCrmData(data);
    } catch (e) {
      setCrmError((e as Error).message);
    } finally {
      setCrmLoading(false);
    }
  }, []);

  const loadLeadDetail = useCallback(async (id: string) => {
    setLeadDetailLoading(true);
    try {
      const res = await fetchCrmLeadDetail(id);
      setLeadDetail(res.lead);
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setLeadDetailLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadWhatsApp();
    loadCrm();
  }, [loadWhatsApp, loadCrm, nav.version]);

  useEffect(() => {
    if (activeLeadId) {
      loadLeadDetail(activeLeadId);
    } else {
      setLeadDetail(null);
    }
  }, [activeLeadId, loadLeadDetail]);

  const activeThread: WaThread | null =
    activeThreadId && waData ? (waData.threads.find((t) => t.id === activeThreadId) ?? null) : null;

  useEffect(() => {
    if (activeThread?.aiDraft && !replyText) {
      setReplyText(activeThread.aiDraft);
    }
  }, [activeThread?.id, activeThread?.aiDraft]);

  async function handleSeedDemo() {
    setDemoBusy(true);
    try {
      const res = await simulateDemoWhatsAppInbound();
      setWaData(res);
      toast(res.addedCount > 0 ? `Loaded ${res.addedCount} demo chats` : "Demo chats already loaded");
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setDemoBusy(false);
    }
  }

  async function handleOpenThread(t: WaThread) {
    setActiveThreadId(t.id);
    setReplyText(t.aiDraft ?? "");
    if (t.unreadCount > 0 && canManageMarketing) {
      try {
        await updateWhatsAppThreadStatus(t.id, { markRead: true });
        setWaData((prev) =>
          prev
            ? {
                ...prev,
                kpis: { ...prev.kpis, unreadThreads: Math.max(0, prev.kpis.unreadThreads - 1) },
                threads: prev.threads.map((x) => (x.id === t.id ? { ...x, unreadCount: 0 } : x)),
              }
            : prev,
        );
      } catch {
        // non-blocking
      }
    }
  }

  async function handleDraftReply() {
    if (!activeThread) return;
    setDraftBusy(true);
    try {
      const res = await draftWhatsAppReply(activeThread.id, replyLang);
      setReplyText(res.draft);
      toast("AI draft ready");
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setDraftBusy(false);
    }
  }

  async function handleSendTextReply() {
    if (!activeThread || !replyText.trim()) return;
    setSendBusy(true);
    try {
      await sendWhatsAppReply(activeThread.id, { text: replyText.trim() });
      setReplyText("");
      toast("Reply sent on WhatsApp");
      await loadWhatsApp();
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setSendBusy(false);
    }
  }

  async function handleSendTemplate(tpl: WaTemplate) {
    if (!activeThread) return;
    setSendBusy(true);
    try {
      await sendWhatsAppReply(activeThread.id, { templateId: tpl.id });
      toast(`Template "${tpl.name}" sent`);
      await loadWhatsApp();
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setSendBusy(false);
    }
  }

  async function handleThreadStatus(status: WaThreadStatus) {
    if (!activeThread) return;
    try {
      await updateWhatsAppThreadStatus(activeThread.id, { status });
      toast(`Marked ${status.toLowerCase()}`);
      await loadWhatsApp();
    } catch (e) {
      toast((e as Error).message, true);
    }
  }

  async function handleChangeStage(stageId: string) {
    if (!leadDetail || leadDetail.stageId === stageId) return;
    setStageBusy(true);
    try {
      await updateCrmLeadStage(leadDetail.id, stageId);
      toast("Deal stage updated");
      await Promise.all([loadLeadDetail(leadDetail.id), loadCrm()]);
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setStageBusy(false);
    }
  }

  async function handleLogActivity() {
    if (!leadDetail || !actTitle.trim()) return;
    setActBusy(true);
    try {
      await logCrmLeadActivity(leadDetail.id, {
        type: actType,
        title: actTitle.trim(),
        body: actBody.trim() || undefined,
      });
      setActTitle("");
      setActBody("");
      toast("Activity logged");
      await Promise.all([loadLeadDetail(leadDetail.id), loadCrm()]);
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setActBusy(false);
    }
  }

  async function handleCreateLead() {
    if (!newLeadName.trim()) return;
    setNewLeadBusy(true);
    try {
      const valueInr = Number(newLeadValue.replace(/[^\d.]/g, "")) || 0;
      const res = await createCrmLead({
        name: newLeadName.trim(),
        phone: newLeadPhone.trim() || undefined,
        company: newLeadCompany.trim() || undefined,
        estimatedValuePaise: Math.round(valueInr * 100),
        temperature: newLeadTemp,
        source: "MANUAL",
      });
      setNewLeadName("");
      setNewLeadPhone("");
      setNewLeadCompany("");
      setNewLeadValue("");
      setNewLeadOpen(false);
      toast(`Lead "${res.lead.name}" added`);
      await loadCrm();
      setActiveLeadId(res.lead.id);
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setNewLeadBusy(false);
    }
  }

  // ---------- WhatsApp Thread Detail ----------
  if (section === "whatsapp" && activeThread) {
    const winBadge = formatWindowBadge(activeThread.sessionWindow);
    const directUrl = buildWaUrl(activeThread.phone, replyText || undefined);
    const approvedTemplates = templates.filter((t) => t.status === "APPROVED");
    const fallbackTemplates = approvedTemplates.length > 0 ? approvedTemplates : templates.slice(0, 4);

    return (
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 32, gap: 12 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={waLoading} onRefresh={loadWhatsApp} />}
      >
        <View style={s.between}>
          <Button small variant="secondary" title="← All chats" onPress={() => setActiveThreadId(null)} />
          {directUrl && (
            <Button
              small
              variant="whatsapp"
              title="Open WhatsApp"
              onPress={() => Linking.openURL(directUrl)}
            />
          )}
        </View>

        <Card style={{ gap: 8 }}>
          <View style={s.between}>
            <View style={{ flex: 1, paddingRight: 8 }}>
              <T bold size={17}>
                {activeThread.contactName}
              </T>
              <T muted size={12}>
                {prettyPhone(activeThread.phone)}
              </T>
            </View>
            <Badge text={winBadge.label} color={winBadge.color} bg={winBadge.bg} />
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            <Badge text={formatIntentBadge(activeThread.intent)} color={C.brandDark} bg={C.brandSoft} />
            {activeThread.optedOut && <Badge text="Opted Out (STOP)" color="#b91c1c" bg="#fee2e2" />}
          </View>
          {canManageMarketing && (
            <Segmented
              value={activeThread.status}
              onChange={handleThreadStatus}
              options={[
                ["OPEN", "Open"],
                ["PENDING", "Pending"],
                ["RESOLVED", "Resolved"],
              ]}
            />
          )}
        </Card>

        <View style={{ gap: 8 }}>
          {activeThread.messages.map((m) => {
            const isOut = m.direction === "OUTBOUND";
            return (
              <View
                key={m.id}
                style={{
                  alignSelf: isOut ? "flex-end" : "flex-start",
                  maxWidth: "86%",
                  backgroundColor: isOut ? "#dcf8c6" : "#fff",
                  borderWidth: 1,
                  borderColor: isOut ? "#bbf7d0" : "#e2e8f0",
                  borderRadius: 16,
                  paddingHorizontal: 12,
                  paddingVertical: 9,
                  gap: 3,
                }}
              >
                <T size={14} style={{ lineHeight: 20 }}>
                  {m.body}
                </T>
                <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 6 }}>
                  {m.templateName ? (
                    <T size={10} style={{ color: C.brandDark, fontWeight: "700" }}>
                      Template: {m.templateName}
                    </T>
                  ) : null}
                  <T muted size={10}>
                    {timeAgo(m.timestamp)}
                    {isOut ? ` · ${m.status}` : ""}
                  </T>
                </View>
              </View>
            );
          })}
        </View>

        {activeThread.optedOut ? (
          <Card style={{ backgroundColor: "#fef2f2", borderColor: "#fecaca" }}>
            <T size={13} style={{ color: "#991b1b" }}>
              This customer replied STOP. Outbound replies are blocked to protect your WhatsApp quality rating.
            </T>
          </Card>
        ) : !canManageMarketing ? (
          <Card style={{ backgroundColor: "#f8fafc" }}>
            <T muted size={12} style={{ textAlign: "center" }}>
              You have read-only access to WhatsApp conversations.
            </T>
          </Card>
        ) : activeThread.sessionWindow.open ? (
          <Card style={{ gap: 10 }}>
            <View style={s.between}>
              <T bold size={14}>
                AI Smart Reply
              </T>
              <View style={{ flexDirection: "row", gap: 4 }}>
                {(["hinglish", "english", "hindi"] as WaReplyLanguage[]).map((lang) => (
                  <Pressable
                    key={lang}
                    onPress={() => setReplyLang(lang)}
                    style={{
                      paddingHorizontal: 8,
                      paddingVertical: 4,
                      borderRadius: 999,
                      backgroundColor: replyLang === lang ? C.brand : "#f1f5f9",
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 11,
                        fontWeight: "700",
                        color: replyLang === lang ? "#fff" : C.muted,
                      }}
                    >
                      {lang[0].toUpperCase() + lang.slice(1)}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
            <Button small variant="secondary" title="✨ Generate AI Draft" loading={draftBusy} onPress={handleDraftReply} />
            <Input
              label="Reply message"
              value={replyText}
              onChangeText={setReplyText}
              multiline
              style={{ minHeight: 82, textAlignVertical: "top" }}
              placeholder="Write your WhatsApp reply..."
            />
            <Button
              title="Send WhatsApp Reply"
              variant="whatsapp"
              loading={sendBusy}
              disabled={!replyText.trim()}
              onPress={handleSendTextReply}
            />
          </Card>
        ) : (
          <Card style={{ gap: 10, backgroundColor: "#fffbeb", borderColor: "#fde68a" }}>
            <T bold size={14} style={{ color: "#92400e" }}>
              24h Session Window Expired
            </T>
            <T size={12} style={{ color: "#92400e", lineHeight: 18 }}>
              Meta requires an approved template to re-engage this customer.
            </T>
            {fallbackTemplates.length === 0 ? (
              <T muted size={12}>
                No templates found yet. Create or seed templates from the web WhatsApp Hub.
              </T>
            ) : (
              fallbackTemplates.map((tpl) => (
                <View
                  key={tpl.id}
                  style={{
                    borderWidth: 1,
                    borderColor: "#fcd34d",
                    backgroundColor: "#fff",
                    borderRadius: 12,
                    padding: 10,
                    gap: 6,
                  }}
                >
                  <View style={s.between}>
                    <T bold size={13}>
                      {tpl.name}
                    </T>
                    <Badge text={tpl.status} color="#92400e" bg="#fef3c7" />
                  </View>
                  <T muted size={12} style={{ lineHeight: 17 }}>
                    {tpl.bodyText}
                  </T>
                  <Button
                    small
                    title="Send Template"
                    variant="whatsapp"
                    loading={sendBusy}
                    onPress={() => handleSendTemplate(tpl)}
                  />
                </View>
              ))
            )}
          </Card>
        )}
      </ScrollView>
    );
  }

  // ---------- CRM Lead Detail ----------
  if (section === "crm" && activeLeadId) {
    if (leadDetailLoading && !leadDetail) return <Loading />;
    const lead = leadDetail ?? crmData?.leads.find((l) => l.id === activeLeadId);
    if (!lead) return <ErrorBox message="Lead not found" onRetry={() => setActiveLeadId(null)} />;
    const stages = lead.pipeline?.stages ?? crmData?.activePipeline.stages ?? [];
    const tc = tempColors(lead.temperature);
    const waUrl = lead.phone ? buildWaUrl(lead.phone) : null;

    return (
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 32, gap: 12 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={leadDetailLoading} onRefresh={() => loadLeadDetail(activeLeadId)} />
        }
      >
        <View style={s.between}>
          <Button small variant="secondary" title="← All leads" onPress={() => setActiveLeadId(null)} />
          <View style={{ flexDirection: "row", gap: 6 }}>
            {lead.phone && (
              <Button small variant="secondary" title="Call" onPress={() => Linking.openURL(`tel:${lead.phone}`)} />
            )}
            {waUrl && (
              <Button small variant="whatsapp" title="WhatsApp" onPress={() => Linking.openURL(waUrl)} />
            )}
          </View>
        </View>

        <Card style={{ gap: 8 }}>
          <View style={s.between}>
            <View style={{ flex: 1, paddingRight: 8 }}>
              <T bold size={18}>
                {lead.name}
              </T>
              {lead.company ? (
                <T muted size={13}>
                  {lead.company}
                </T>
              ) : null}
              {lead.phone ? (
                <T muted size={12}>
                  {prettyPhone(lead.phone)}
                </T>
              ) : null}
            </View>
            <View style={{ alignItems: "flex-end", gap: 4 }}>
              <T bold size={16}>
                {rupees(lead.estimatedValuePaise)}
              </T>
              <Badge text={`${lead.temperature} · ${lead.score}/100`} color={tc.color} bg={tc.bg} />
            </View>
          </View>

          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            <Badge text={lead.source} color={C.brandDark} bg={C.brandSoft} />
            <Badge text={lead.status} color={C.muted} bg="#f1f5f9" />
          </View>

          {stages.length > 0 && (
            <View style={{ marginTop: 4, gap: 6 }}>
              <T bold size={12} muted>
                Pipeline stage
              </T>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {stages.map((st) => {
                  const active = st.id === lead.stageId;
                  return (
                    <Pressable
                      key={st.id}
                      disabled={!canWriteOps || stageBusy}
                      onPress={() => handleChangeStage(st.id)}
                      style={{
                        paddingHorizontal: 12,
                        paddingVertical: 7,
                        borderRadius: 999,
                        borderWidth: 1,
                        borderColor: active ? st.color : C.border,
                        backgroundColor: active ? st.color : "#fff",
                        opacity: stageBusy ? 0.6 : 1,
                      }}
                    >
                      <Text style={{ fontSize: 12, fontWeight: "700", color: active ? "#fff" : C.text }}>
                        {st.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          )}
        </Card>

        {canWriteOps && (
          <Card style={{ gap: 10 }}>
            <T bold size={14}>
              Log activity
            </T>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {(["NOTE", "CALL", "WHATSAPP", "EMAIL", "TASK"] as CrmActivityType[]).map((type) => (
                <Pressable
                  key={type}
                  onPress={() => setActType(type)}
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 5,
                    borderRadius: 999,
                    backgroundColor: actType === type ? C.ink : "#f1f5f9",
                  }}
                >
                  <Text style={{ fontSize: 11, fontWeight: "700", color: actType === type ? "#fff" : C.muted }}>
                    {type}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
            <Input
              label="Summary *"
              value={actTitle}
              onChangeText={setActTitle}
              placeholder="e.g. Shared festival quote over call"
            />
            <Input
              label="Details (optional)"
              value={actBody}
              onChangeText={setActBody}
              multiline
              style={{ minHeight: 62, textAlignVertical: "top" }}
              placeholder="Next steps or notes..."
            />
            <Button small title="Log activity" loading={actBusy} disabled={!actTitle.trim()} onPress={handleLogActivity} />
          </Card>
        )}

        <Card style={{ gap: 8 }}>
          <T bold size={14}>
            Activity timeline ({lead.activities?.length ?? 0})
          </T>
          {(lead.activities ?? []).length === 0 ? (
            <T muted size={12}>
              No activities logged yet.
            </T>
          ) : (
            (lead.activities ?? []).map((a, idx) => (
              <View
                key={a.id}
                style={{
                  paddingTop: idx ? 8 : 0,
                  borderTopWidth: idx ? 1 : 0,
                  borderTopColor: "#f1f5f9",
                  gap: 2,
                }}
              >
                <View style={s.between}>
                  <Badge text={a.type} color={C.brandDark} bg={C.brandSoft} />
                  <T muted size={11}>
                    {timeAgo(a.createdAt)}
                  </T>
                </View>
                <T bold size={13}>
                  {a.title}
                </T>
                {a.body ? (
                  <T muted size={12}>
                    {a.body}
                  </T>
                ) : null}
              </View>
            ))
          )}
        </Card>
      </ScrollView>
    );
  }

  // ---------- Unified List View ----------
  const unreadWa = waData?.kpis.unreadThreads ?? 0;
  const hotCrm = (crmData?.leads ?? []).filter((l) => l.status === "OPEN" && l.temperature === "HOT").length;

  const filteredThreads = (waData?.threads ?? []).filter((t) => {
    if (waFilter !== "ALL" && t.status !== waFilter) return false;
    const q = waQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      t.contactName.toLowerCase().includes(q) ||
      t.phone.toLowerCase().includes(q) ||
      t.lastMessagePreview.toLowerCase().includes(q)
    );
  });

  const filteredLeads = (crmData?.leads ?? []).filter((l) => {
    if (crmTempFilter !== "ALL" && l.temperature !== crmTempFilter) return false;
    const q = crmQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      l.name.toLowerCase().includes(q) ||
      (l.phone ?? "").toLowerCase().includes(q) ||
      (l.company ?? "").toLowerCase().includes(q)
    );
  });

  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, paddingBottom: 32, gap: 12 }}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl
          refreshing={section === "whatsapp" ? waLoading : crmLoading}
          onRefresh={section === "whatsapp" ? loadWhatsApp : loadCrm}
        />
      }
    >
      <Segmented
        value={section}
        onChange={setSection}
        options={[
          ["whatsapp", unreadWa > 0 ? `WhatsApp (${unreadWa})` : "WhatsApp"],
          ["crm", hotCrm > 0 ? `CRM Leads (${hotCrm} Hot)` : "CRM Leads"],
        ]}
      />

      {section === "whatsapp" ? (
        waError ? (
          <ErrorBox message={waError} onRetry={loadWhatsApp} />
        ) : !waData ? (
          <Loading />
        ) : (
          <>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Card style={{ flex: 1, padding: 12, gap: 2 }}>
                <T muted size={11} bold>
                  Open
                </T>
                <T bold size={18}>
                  {waData.kpis.openThreads}
                </T>
              </Card>
              <Card style={{ flex: 1, padding: 12, gap: 2 }}>
                <T muted size={11} bold>
                  24h Active
                </T>
                <T bold size={18} style={{ color: C.got }}>
                  {waData.kpis.activeWindow24h}
                </T>
              </Card>
              <Card style={{ flex: 1, padding: 12, gap: 2 }}>
                <T muted size={11} bold>
                  Expired
                </T>
                <T bold size={18} style={{ color: C.gave }}>
                  {waData.kpis.windowExpired}
                </T>
              </Card>
            </View>

            <TextInput
              placeholder="🔍  Search customer, phone, message"
              placeholderTextColor={C.faint}
              value={waQuery}
              onChangeText={setWaQuery}
              style={s.input}
            />

            <Segmented
              value={waFilter}
              onChange={setWaFilter}
              options={[
                ["ALL", "All"],
                ["OPEN", "Open"],
                ["PENDING", "Pending"],
                ["RESOLVED", "Resolved"],
              ]}
            />

            {filteredThreads.length === 0 ? (
              <EmptyState
                icon="💬"
                title={waData.threads.length === 0 ? "No WhatsApp chats yet" : "No chats match this filter"}
                subtitle={
                  waData.threads.length === 0
                    ? "Load sample inbound chats to test 2-way replies, AI drafts, and 24h session windows."
                    : "Try clearing the search or switching filters."
                }
                action={
                  waData.threads.length === 0 && canManageMarketing
                    ? { label: demoBusy ? "Loading..." : "Load demo chats", onPress: handleSeedDemo }
                    : undefined
                }
              />
            ) : (
              filteredThreads.map((t) => {
                const winBadge = formatWindowBadge(t.sessionWindow);
                return (
                  <Pressable key={t.id} onPress={() => handleOpenThread(t)}>
                    <Card style={{ gap: 6 }}>
                      <View style={s.between}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1 }}>
                          <T bold size={15}>
                            {t.contactName}
                          </T>
                          {t.unreadCount > 0 && (
                            <Badge text={`${t.unreadCount}`} color="#fff" bg={C.whatsapp} />
                          )}
                        </View>
                        <T muted size={11}>
                          {timeAgo(t.lastMessageAt)}
                        </T>
                      </View>
                      <Text numberOfLines={2} style={{ color: C.muted, fontSize: 13, lineHeight: 18 }}>
                        {t.lastMessagePreview}
                      </Text>
                      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                        <Badge text={winBadge.label} color={winBadge.color} bg={winBadge.bg} />
                        <Badge text={formatIntentBadge(t.intent)} color={C.brandDark} bg={C.brandSoft} />
                        {t.optedOut && <Badge text="Opted out" color="#b91c1c" bg="#fee2e2" />}
                      </View>
                    </Card>
                  </Pressable>
                );
              })
            )}
          </>
        )
      ) : crmError ? (
        <ErrorBox message={crmError} onRetry={loadCrm} />
      ) : !crmData ? (
        <Loading />
      ) : (
        <>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Card style={{ flex: 1, padding: 12, gap: 2 }}>
              <T muted size={11} bold>
                Open Deals
              </T>
              <T bold size={18}>
                {crmData.summary.openLeads}
              </T>
            </Card>
            <Card style={{ flex: 1, padding: 12, gap: 2 }}>
              <T muted size={11} bold>
                Pipeline
              </T>
              <T bold size={15}>
                {rupees(crmData.summary.pipelineValuePaise)}
              </T>
            </Card>
            <Card style={{ flex: 1, padding: 12, gap: 2 }}>
              <T muted size={11} bold>
                Won
              </T>
              <T bold size={18} style={{ color: C.got }}>
                {crmData.summary.wonLeads}
              </T>
            </Card>
          </View>

          <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
            <TextInput
              placeholder="🔍  Search leads, phone, company"
              placeholderTextColor={C.faint}
              value={crmQuery}
              onChangeText={setCrmQuery}
              style={[s.input, { flex: 1 }]}
            />
            {canWriteOps && <Button small title="+ Lead" onPress={() => setNewLeadOpen(true)} />}
          </View>

          <Segmented
            value={crmTempFilter}
            onChange={setCrmTempFilter}
            options={[
              ["ALL", "All"],
              ["HOT", "Hot"],
              ["WARM", "Warm"],
              ["COLD", "Cold"],
            ]}
          />

          {filteredLeads.length === 0 ? (
            <EmptyState
              icon="📇"
              title={crmData.leads.length === 0 ? "No CRM leads yet" : "No leads match this filter"}
              subtitle="Add a lead to track deal stages, scores, and follow-up activities on mobile."
              action={
                canWriteOps ? { label: "+ Add Lead", onPress: () => setNewLeadOpen(true) } : undefined
              }
            />
          ) : (
            filteredLeads.map((l) => {
              const tc = tempColors(l.temperature);
              return (
                <Pressable key={l.id} onPress={() => setActiveLeadId(l.id)}>
                  <Card style={{ gap: 6 }}>
                    <View style={s.between}>
                      <View style={{ flex: 1, paddingRight: 8 }}>
                        <T bold size={15}>
                          {l.name}
                        </T>
                        <T muted size={12}>
                          {l.company || (l.phone ? prettyPhone(l.phone) : l.source)}
                        </T>
                      </View>
                      <T bold size={15}>
                        {rupees(l.estimatedValuePaise)}
                      </T>
                    </View>
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                      <Badge text={l.stage.name} color="#fff" bg={l.stage.color || C.brand} />
                      <Badge text={`${l.temperature} · ${l.score}`} color={tc.color} bg={tc.bg} />
                      <Badge text={`${l._count?.activities ?? 0} logs`} color={C.muted} bg="#f1f5f9" />
                    </View>
                  </Card>
                </Pressable>
              );
            })
          )}
        </>
      )}

      <Sheet visible={newLeadOpen} onClose={() => setNewLeadOpen(false)} title="New CRM Lead">
        <Input label="Name *" value={newLeadName} onChangeText={setNewLeadName} placeholder="e.g. Priya Mehta" />
        <Input
          label="Phone"
          value={newLeadPhone}
          onChangeText={setNewLeadPhone}
          keyboardType="phone-pad"
          placeholder="10-digit mobile number"
        />
        <Input label="Company (optional)" value={newLeadCompany} onChangeText={setNewLeadCompany} placeholder="e.g. Mehta Traders" />
        <Input
          label="Estimated Deal Value (₹)"
          value={newLeadValue}
          onChangeText={setNewLeadValue}
          keyboardType="decimal-pad"
          placeholder="e.g. 25000"
        />
        <T muted size={12} style={{ marginBottom: 6 }}>
          Temperature
        </T>
        <Segmented
          value={newLeadTemp}
          onChange={setNewLeadTemp}
          options={[
            ["HOT", "Hot"],
            ["WARM", "Warm"],
            ["COLD", "Cold"],
          ]}
        />
        <Button
          title="Save Lead"
          loading={newLeadBusy}
          disabled={!newLeadName.trim()}
          onPress={handleCreateLead}
          style={{ marginTop: 14, marginBottom: 8 }}
        />
      </Sheet>
    </ScrollView>
  );
}
