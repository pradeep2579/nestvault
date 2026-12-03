import { describe, expect, it } from "vitest";
import { formatReportMessage, istDayRange, parseStageDetail, reportRecipients, summarizeDay, todayIST, validDay, whatsappLink } from "../src/lib/daily-report";

describe("India-time day", () => {
  it("runs from 18:30 UTC the day before to 18:30 UTC", () => {
    const { start, end } = istDayRange("2026-12-03");
    expect(start.toISOString()).toBe("2026-12-02T18:30:00.000Z");
    expect(end.toISOString()).toBe("2026-12-03T18:30:00.000Z");
  });
  it("uses the IST date even when UTC is still the previous day", () => {
    expect(todayIST(new Date("2026-12-02T20:00:00Z"))).toBe("2026-12-03");
    expect(validDay("2026-02-30")).toBe(false);
    expect(validDay("2026-12-03")).toBe(true);
  });
});

describe("parseStageDetail", () => {
  it("reads the destination stage and lost reason", () => {
    expect(parseStageDetail("Stage: contacted → won")).toEqual({ to: "won", reason: null });
    expect(parseStageDetail("Stage: tour scheduled → lost (Price too high)")).toEqual({ to: "lost", reason: "Price too high" });
    expect(parseStageDetail("Assigned to a@b.c")).toBeNull();
  });
});

describe("summarizeDay", () => {
  const ev = (lead_id: string, detail: string, t: string) => ({ lead_id, detail, created_at: `2026-12-03T${t}:00Z` });
  it("counts the final stage per lead and sums won value", () => {
    const report = summarizeDay("2026-12-03", { newLeads: 5, followUps: 2, open: 9, wonValues: { a: 12000, b: 8000 },
      stageEvents: [ev("a", "Stage: contacted → won", "05:00"), ev("b", "Stage: new → won", "06:00"), ev("b", "Stage: won → contacted", "07:00"), ev("c", "Stage: new → lost (Price)", "06:00"),
        ev("d", "Stage: new → lost", "06:30"), ev("e", "Stage: contacted → tour completed", "06:45")] });
    expect(report).toMatchObject({ converted: 1, convertedValue: 12000, lost: 2, toursCompleted: 1, newLeads: 5, followUps: 2, open: 9 });
    expect(report.lostReasons).toEqual([{ reason: "No reason given", count: 1 }, { reason: "Price", count: 1 }]);
  });
  it("formats a WhatsApp message and link", () => {
    const text = formatReportMessage(summarizeDay("2026-12-03", { newLeads: 0, followUps: 0, open: 0, wonValues: {}, stageEvents: [] }));
    expect(text).toContain("Converted: 0");
    expect(whatsappLink("a b", "+91 98765-43210")).toBe("https://api.whatsapp.com/send?phone=919876543210&text=a%20b");
    expect(whatsappLink("x")).toBe("https://api.whatsapp.com/send?text=x");
    expect(whatsappLink("📊\nok", "919876543210")).toContain("text=%F0%9F%93%8A%0Aok");
    expect(reportRecipients("919876543210, 12")).toEqual(["919876543210"]);
  });
});
