/**
 * <summary>Cron entrypoint for one-idea-deep-research (Workflow E).
 * Runs every 3 days at 06:30 America/New_York (30 min after Workflow D).</summary>
 */
import "dotenv/config";
import cron from "node-cron";
import { runOneCycle } from "./workflow.js";

const CRON = process.env.SCHEDULE_CRON || "30 6 * * *";
const TZ = process.env.SCHEDULE_TZ || "America/New_York";
const ANCHOR = process.env.SCHEDULE_ANCHOR || new Date().toISOString().slice(0, 10);
const INTERVAL = Number(process.env.SCHEDULE_DAYS_INTERVAL || 3);

function isCadenceDay(d: Date): boolean {
  const a = new Date(ANCHOR + "T00:00:00Z");
  const diff = Math.floor((d.getTime() - a.getTime()) / 86400000);
  return diff >= 0 && diff % INTERVAL === 0;
}

async function main() {
  if (process.argv.includes("--once")) { await runOneCycle(); return; }
  console.log(`[one-idea-deep-research] cron \"${CRON}\" tz=${TZ}`);
  cron.schedule(CRON, async () => {
    if (!isCadenceDay(new Date())) return;
    try { await runOneCycle(); } catch (e) { console.error(e); }
  }, { timezone: TZ });
}
main().catch((e) => { console.error(e); process.exit(1); });
