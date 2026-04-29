/**
 * <summary>
 * Two-pass deep-research loop for THE one and only idea (Workflow E).
 *
 * Pass H1: Selector + Research Planner
 *   Reads the last 3-4 days of `Finalized` (D's output, ~10 ideas) and asks
 *   Gemini to pick THE single strongest idea + identify 3-5 deep-research
 *   angles to investigate.
 *
 * Pass H2: Deep Synthesis
 *   Given the chosen idea + research angles, produce a founder-grade memo
 *   with all 11 questions: why better, why build, build difficulty,
 *   monetisation, market size, problem solved, why best, common apps, why
 *   build another, what's missing, why strongest, plus references.
 *
 * Output: presentation-quality Notion page + 1 row in `One and Only Idea`
 * sheet tab + Telegram notification. Runs comfortably under the n8n 5-min
 * execution cap (each Gemini call ~1-2 min on Pro, ~30-60s on Flash).
 * </summary>
 */

import { readTab, appendRows } from "./lib/sheets.js";
import { runGemini, parseGeminiJSON } from "./lib/gemini.js";
import { createPage, h1, h2, h3, para, bullet, divider, callout, quote } from "./lib/notion.js";
import { sendTelegram } from "./lib/telegram.js";

const SHEET_ID = process.env.GOOGLE_SHEET_ID!;
const NOTION_DB = process.env.NOTION_DB_ONE_IDEA!;

interface H1Result { selected_rank: number; selected_idea: string; selected_idea_summary: string; selection_rationale: string; research_angles: string[]; }
interface H2Result {
  idea: string; tagline: string; emoji: string; category: string;
  problem_solved: string; pain_points: string[];
  why_better_than_others: string; why_build_this_app: string;
  build_difficulty: { complexity_score: number; complexity_summary: string; tech_stack: string[]; estimated_timeline: string; key_risks: string[]; };
  monetization: { model_summary: string; pricing_tiers: Array<{ tier: string; price: string; features: string }>; revenue_path_to_1m: string; };
  market_size: { tam: string; sam: string; som: string; supporting_evidence: string; };
  common_apps: Array<{ name: string; what_they_do: string; users_or_revenue: string; weakness: string; }>;
  whats_missing_in_those_apps: string[];
  why_build_another: string; why_strongest: string; why_the_best: string;
  references: Array<{ title: string; url: string; }>;
}

function buildH1Prompt(rows: Record<string, string>[]): string {
  return [
    "You are a top-tier startup picker. Pick THE one and only idea worth building right now.",
    "Identify 3-5 specific deep-research angles for the next pass.",
    "RESPOND WITH EXACTLY ONE JSON OBJECT — NO PROSE, NO MARKDOWN, NO CODE FENCES.",
    "Schema: { selected_rank, selected_idea, selected_idea_summary, selection_rationale, research_angles: [] }",
    "",
    `Pool of ${rows.length} finalized ideas:`,
    JSON.stringify(rows, null, 2),
  ].join("\n");
}

function buildH2Prompt(chosen: Record<string, string>, h1: H1Result): string {
  return [
    "You are a Y Combinator partner writing the final, founder-grade memo for the one selected idea.",
    "Be specific. Use real company names, prices, market figures. Confident, professional voice. No hype.",
    "",
    "SELECTED IDEA:",
    `  Name: ${chosen.Idea || h1.selected_idea}`,
    `  Problem: ${chosen.Problem || ""}`,
    `  Target users: ${chosen["Target Users"] || ""}`,
    `  Why it wins: ${chosen["Why It Wins"] || ""}`,
    `  MVP: ${chosen.MVP || ""}`,
    `  Reasoning so far: ${chosen.Reasoning || ""}`,
    `  Pain ${chosen["Pain Score"] || ""}/10 — Demand ${chosen["Demand Level"] || ""}`,
    "",
    "Pass H1 selection rationale:",
    h1.selection_rationale,
    "",
    "Research angles to investigate:",
    (h1.research_angles || []).map((a, i) => `  ${i + 1}. ${a}`).join("\n"),
    "",
    "RESPOND WITH EXACTLY ONE JSON OBJECT — NO PROSE, NO MARKDOWN, NO CODE FENCES.",
    "Schema: { idea, tagline, emoji, category, problem_solved, pain_points: [], why_better_than_others, why_build_this_app, build_difficulty: {complexity_score, complexity_summary, tech_stack: [], estimated_timeline, key_risks: []}, monetization: {model_summary, pricing_tiers: [{tier, price, features}], revenue_path_to_1m}, market_size: {tam, sam, som, supporting_evidence}, common_apps: [{name, what_they_do, users_or_revenue, weakness}], whats_missing_in_those_apps: [], why_build_another, why_strongest, why_the_best, references: [{title, url}] }",
  ].join("\n");
}

function buildNotionBlocks(p: H2Result, poolCount: number): object[] {
  const blocks: object[] = [];
  blocks.push(callout(p.emoji || "💎", `${p.tagline || ""}${p.category ? ` — ${p.category}` : ""}`));
  blocks.push(divider());
  blocks.push(h2("🎯 The Problem I'm Solving"));
  blocks.push(para(p.problem_solved || ""));
  for (const x of p.pain_points || []) blocks.push(bullet(x));
  blocks.push(divider());
  blocks.push(h2("🏆 Why This Is Better Than The Others"));
  blocks.push(para(p.why_better_than_others || ""));
  blocks.push(divider());
  blocks.push(h2("🚀 Why You Should Build This App"));
  blocks.push(para(p.why_build_this_app || ""));
  blocks.push(divider());
  blocks.push(h2("📈 How Big Is The Market?"));
  const m = p.market_size || ({} as H2Result["market_size"]);
  blocks.push(callout("💰", `TAM: ${m.tam || "–"} • SAM: ${m.sam || "–"} • SOM: ${m.som || "–"}`));
  if (m.supporting_evidence) blocks.push(para(m.supporting_evidence));
  blocks.push(divider());
  blocks.push(h2("🛠 How Hard Is It To Build?"));
  const b = p.build_difficulty || ({} as H2Result["build_difficulty"]);
  blocks.push(callout("⚡", `Complexity ${b.complexity_score || "–"}/10 — ${b.complexity_summary || ""}`));
  if ((b.tech_stack || []).length) { blocks.push(h3("Tech stack")); for (const t of b.tech_stack) blocks.push(bullet(t)); }
  if (b.estimated_timeline) { blocks.push(h3("Estimated timeline")); blocks.push(para(b.estimated_timeline)); }
  if ((b.key_risks || []).length) { blocks.push(h3("Key build risks")); for (const r of b.key_risks) blocks.push(bullet(r)); }
  blocks.push(divider());
  blocks.push(h2("💰 How Will I Get Money?"));
  const mon = p.monetization || ({} as H2Result["monetization"]);
  if (mon.model_summary) blocks.push(para(mon.model_summary));
  if ((mon.pricing_tiers || []).length) { blocks.push(h3("Pricing tiers")); for (const t of mon.pricing_tiers) blocks.push(bullet(`${t.tier} — ${t.price}: ${t.features}`)); }
  if (mon.revenue_path_to_1m) { blocks.push(h3("Path to $1M ARR")); blocks.push(para(mon.revenue_path_to_1m)); }
  blocks.push(divider());
  blocks.push(h2("🔍 Common Apps With The Same Idea"));
  for (const a of p.common_apps || []) {
    blocks.push(h3(a.name || "(unnamed)"));
    if (a.what_they_do) blocks.push(para(`What they do: ${a.what_they_do}`));
    if (a.users_or_revenue) blocks.push(para(`Scale: ${a.users_or_revenue}`));
    if (a.weakness) blocks.push(callout("⚠️", `Weakness: ${a.weakness}`));
  }
  blocks.push(divider());
  blocks.push(h2("🚫 What's Missing In Those Apps?"));
  for (const x of p.whats_missing_in_those_apps || []) blocks.push(bullet(x));
  blocks.push(divider());
  blocks.push(h2("✨ Why Build Another?"));
  blocks.push(para(p.why_build_another || ""));
  blocks.push(divider());
  blocks.push(h2("💪 Why This Is The Strongest"));
  blocks.push(para(p.why_strongest || ""));
  blocks.push(divider());
  blocks.push(h2("🌟 Why I Think This Is The Best"));
  blocks.push(quote(p.why_the_best || ""));
  blocks.push(divider());
  blocks.push(h2("📚 References"));
  for (const r of p.references || []) blocks.push(bullet(`${r.title || ""}${r.url ? ` — ${r.url}` : ""}`));
  blocks.push(divider());
  blocks.push(para(`_Synthesized from ${poolCount} finalized ideas. Selected by Pass H1, deep-researched by Pass H2._`));
  return blocks;
}

export async function runOneCycle(): Promise<void> {
  const today = new Date().toISOString().slice(0, 10);
  const rows = await readTab(SHEET_ID, "Finalized");
  const recent = rows.filter((r) => {
    const t = Date.parse((r.Date || "").slice(0, 10) + "T00:00:00Z");
    return !isNaN(t) && Date.now() - t <= 4 * 24 * 60 * 60 * 1000;
  });
  const pool = recent.length ? recent : rows.slice(-30);
  if (pool.length === 0) { console.log("[E] no rows"); return; }

  // Pass H1 — pick THE one + research angles
  const h1Out = parseGeminiJSON<H1Result>(await runGemini(buildH1Prompt(pool)), { selected_rank: 1, selected_idea: "", selected_idea_summary: "", selection_rationale: "", research_angles: [] });

  // Find the chosen row (best-effort lookup by name)
  const want = h1Out.selected_idea.toLowerCase().trim();
  const chosen = pool.find((r) => (r.Idea || "").toLowerCase().trim() === want)
    || pool.find((r) => (r.Idea || "").toLowerCase().includes(want.slice(0, Math.min(want.length, 30))))
    || pool[0];

  // Pass H2 — deep synthesis
  const h2Out = parseGeminiJSON<H2Result>(await runGemini(buildH2Prompt(chosen, h1Out)), {} as H2Result);

  const url = await createPage(NOTION_DB, `💎 ${h2Out.idea || chosen.Idea || ""} — ${today}`, [h1(`💎 ${h2Out.idea || chosen.Idea || ""}`), ...buildNotionBlocks(h2Out, pool.length)], "💎", "https://images.unsplash.com/photo-1454165804606-c3d57bc86b40?w=1600");

  // Append single row to "One and Only Idea" tab
  const mkt = h2Out.market_size || ({} as H2Result["market_size"]);
  const bd = h2Out.build_difficulty || ({} as H2Result["build_difficulty"]);
  const mon = h2Out.monetization || ({} as H2Result["monetization"]);
  const tiers = (mon.pricing_tiers || []).map((t) => `${t.tier}: ${t.price}`).join(" | ");
  const apps = (h2Out.common_apps || []).map((a) => `${a.name}: ${a.what_they_do}`).join(" | ");
  const refs = (h2Out.references || []).map((r) => `${r.title} (${r.url})`).join(" | ");
  await appendRows(SHEET_ID, "One and Only Idea", [{
    Date: today, Idea: h2Out.idea, Tagline: h2Out.tagline,
    "Why Better": h2Out.why_better_than_others, "Why Build It": h2Out.why_build_this_app,
    "Build Difficulty": `${bd.complexity_score}/10 ${bd.complexity_summary}`,
    Monetization: `${mon.model_summary} Tiers: ${tiers}`,
    "Market Size": `TAM: ${mkt.tam} | SAM: ${mkt.sam} | SOM: ${mkt.som}`,
    "Problem Solved": h2Out.problem_solved, "Why The Best": h2Out.why_the_best,
    "Common Apps": apps, "Why Build Another": h2Out.why_build_another,
    "Whats Missing": (h2Out.whats_missing_in_those_apps || []).join(" | "),
    "Why Strongest": h2Out.why_strongest, References: refs, "Notion URL": url,
  }]);

  await sendTelegram(`💎 *The One and Only Idea — ${today}*\n\n*${h2Out.idea}*\n_${h2Out.tagline}_\n\n[Open the full memo](${url})`);
  console.log(`[E] done — ${h2Out.idea} — ${url}`);
}
