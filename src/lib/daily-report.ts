import type { SupabaseClient } from "@supabase/supabase-js";

const IST_OFFSET = 330 * 60_000;
const DAY = 86_400_000;

export const todayIST = (now: Date = new Date()) => new Date(now.getTime() + IST_OFFSET).toISOString().slice(0, 10);

export const validDay = (value: unknown): value is string =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;

// Start (inclusive) and end (exclusive) of an India-time calendar day, as real instants.
export function istDayRange(day: string) {
  const start = new Date(Date.parse(`${day}T00:00:00Z`) - IST_OFFSET);
  return { start, end: new Date(start.getTime() + DAY) };
}

// Stage changes are logged as "Stage: contacted → won" or "Stage: tour scheduled → lost (price too high)".
export function parseStageDetail(detail: string): { to: string; reason: string | null } | null {
  const match = /→\s*([^()]+?)\s*(?:\((.*)\))?\s*$/.exec(detail);
  if (!match) return null;
  return { to: match[1].trim().replaceAll("_", " ").toLowerCase(), reason: match[2]?.trim() || null };
}

export type StageEvent = { lead_id: string; detail: string; created_at: string };
export type DailyReport = {
  day: string; newLeads: number; converted: number; convertedValue: number; lost: number; lostReasons: { reason: string; count: number }[];
  toursCompleted: number; followUps: number; open: number;
};

// The last stage a lead was moved to that day decides whether it counts as converted or lost.
export function summarizeDay(day: string, input: { newLeads: number; stageEvents: StageEvent[]; followUps: number; open: number; wonValues: Record<string, number> }): DailyReport {
  const finalStage = new Map<string, { to: string; reason: string | null }>();
  const toured = new Set<string>();
  const events = [...input.stageEvents].sort((a, b) => a.created_at.localeCompare(b.created_at));
  for (const event of events) {
    const parsed = parseStageDetail(event.detail);
    if (!parsed) continue;
    finalStage.set(event.lead_id, parsed);
    if (parsed.to === "tour completed") toured.add(event.lead_id);
  }
  let converted = 0, convertedValue = 0, lost = 0;
  const reasons = new Map<string, number>();
  for (const [leadId, { to, reason }] of finalStage) {
    if (to === "won") { converted++; convertedValue += input.wonValues[leadId] || 0; }
    else if (to === "lost") { lost++; const key = reason || "No reason given"; reasons.set(key, (reasons.get(key) || 0) + 1); }
  }
  return { day, newLeads: input.newLeads, converted, convertedValue, lost, toursCompleted: toured.size, followUps: input.followUps, open: input.open,
    lostReasons: [...reasons].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason)) };
}

const rupees = (value: number) => `₹${Math.round(value).toLocaleString("en-IN")}`;

export function formatReportMessage(report: DailyReport) {
  const date = new Date(`${report.day}T00:00:00Z`).toLocaleDateString("en-IN", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
  const lines = [`📊 *Nest Vault daily report* – ${date}`, "",
    `🆕 New enquiries: ${report.newLeads}`,
    `✅ Converted: ${report.converted}${report.converted ? ` (${rupees(report.convertedValue)}/month)` : ""}`,
    `❌ Not converted (lost): ${report.lost}`];
  for (const { reason, count } of report.lostReasons) lines.push(`   • ${reason}: ${count}`);
  lines.push(`🏢 Tours completed: ${report.toursCompleted}`, `📞 Follow-up updates: ${report.followUps}`, `📂 Open leads right now: ${report.open}`);
  return lines.join("\n");
}

// Digits only. With no number, WhatsApp lets the person pick who to send it to.
// api.whatsapp.com is used on purpose: the wa.me short link redirects and replaces every emoji with "�".
export function whatsappLink(text: string, number?: string | null) {
  const digits = (number || "").replace(/\D/g, "");
  return `https://api.whatsapp.com/send?${digits ? `phone=${digits}&` : ""}text=${encodeURIComponent(text)}`;
}

export function reportRecipients(value: string | undefined) {
  return (value || "").split(",").map(item => item.replace(/\D/g, "")).filter(item => item.length >= 10);
}

export async function getDailyReport(client: SupabaseClient, day: string): Promise<DailyReport> {
  const { start, end } = istDayRange(day);
  const from = start.toISOString(), to = end.toISOString();
  const [created, stageRows, followUps, open] = await Promise.all([
    client.from("leads").select("id", { count: "exact", head: true }).eq("is_test", false).gte("created_at", from).lt("created_at", to),
    client.from("lead_activity").select("lead_id,detail,created_at,leads!inner(is_test)").eq("kind", "stage").eq("leads.is_test", false).gte("created_at", from).lt("created_at", to).order("created_at").limit(5000),
    client.from("lead_activity").select("id,leads!inner(is_test)", { count: "exact", head: true }).eq("kind", "follow_up").eq("leads.is_test", false).gte("created_at", from).lt("created_at", to),
    client.from("leads").select("id", { count: "exact", head: true }).eq("is_test", false).in("stage", ["new", "contacted", "tour_scheduled", "tour_completed"]),
  ]);
  for (const result of [created, stageRows, followUps, open]) if (result.error) throw new Error(result.error.message);
  const stageEvents = (stageRows.data ?? []) as unknown as StageEvent[];
  const wonIds = [...new Set(stageEvents.filter(event => parseStageDetail(event.detail)?.to === "won").map(event => event.lead_id))];
  const wonValues: Record<string, number> = {};
  if (wonIds.length) {
    const { data, error } = await client.from("leads").select("id,won_value").in("id", wonIds);
    if (error) throw new Error(error.message);
    for (const row of data ?? []) wonValues[row.id] = Number(row.won_value) || 0;
  }
  return summarizeDay(day, { newLeads: created.count ?? 0, stageEvents, followUps: followUps.count ?? 0, open: open.count ?? 0, wonValues });
}
