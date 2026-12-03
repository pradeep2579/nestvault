import { db } from "@/lib/supabase";
import { requirePageActor } from "@/lib/admin-page";
import { formatReportMessage, getDailyReport, reportRecipients, todayIST, validDay, whatsappLink } from "@/lib/daily-report";
import ReportShare from "@/components/admin/ReportShare";

type Props = { searchParams: Promise<{ date?: string }> };

export default async function DailyReportPage({ searchParams }: Props) {
  await requirePageActor();
  const { date } = await searchParams;
  const today = todayIST();
  const day = validDay(date) && date <= today ? date : today;
  const report = await getDailyReport(db(), day);
  const text = formatReportMessage(report);
  const recipients = reportRecipients(process.env.REPORT_WHATSAPP_NUMBER);
  const links = recipients.length ? recipients.map(number => ({ label: `Send to WhatsApp (+${number})`, href: whatsappLink(text, number) })) : [{ label: "Send to WhatsApp", href: whatsappLink(text) }];
  const cards = [["New enquiries", report.newLeads, "Received this day"], ["Converted", report.converted, report.converted ? `₹${Math.round(report.convertedValue).toLocaleString("en-IN")}/month` : "Moved to won"],
    ["Not converted", report.lost, "Moved to lost"], ["Tours completed", report.toursCompleted, "Moved to tour completed"], ["Follow-up updates", report.followUps, "Logged this day"], ["Open leads", report.open, "Right now"]] as const;
  return <>
    <div className="admin-page-heading"><p className="admin-eyebrow">DAILY REPORT</p><h1>Daily activity</h1><p>Review the day and share it on WhatsApp with one tap.</p></div>
    <form method="get" className="admin-card admin-row" style={{ marginBottom: "1.5rem", gap: 10, alignItems: "center" }}>
      <label htmlFor="report-date">Date</label>
      <input id="report-date" type="date" name="date" defaultValue={day} max={today} />
      <button className="admin-button admin-button-outline">Show report</button>
    </form>
    <div className="crm-cards" style={{ marginBottom: "1.5rem" }}>{cards.map(([title, value, hint]) => <div key={title} className="admin-card crm-card"><span>{title}</span><strong>{value}</strong><small>{hint}</small></div>)}</div>
    {report.lostReasons.length > 0 && <section className="admin-card" style={{ marginBottom: "1.5rem" }}><h2>Why leads were lost</h2>
      <ul className="crm-feed">{report.lostReasons.map(item => <li key={item.reason}><span>{item.reason}</span><strong>{item.count}</strong></li>)}</ul></section>}
    <section className="admin-card"><h2>WhatsApp message</h2>
      <pre style={{ whiteSpace: "pre-wrap", font: "inherit", margin: "12px 0 16px" }}>{text}</pre>
      <ReportShare links={links} text={text} />
      {!recipients.length && <p className="crm-muted" style={{ marginTop: 10 }}>Set <code>REPORT_WHATSAPP_NUMBER</code> to send straight to a number. Until then WhatsApp asks who to send it to.</p>}
    </section>
  </>;
}
