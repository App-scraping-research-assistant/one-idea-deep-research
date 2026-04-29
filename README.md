# one-idea-deep-research

> TypeScript / Node 20 mirror of n8n **Workflow E — The One and Only Idea**.
> Runs every 3 days at 06:30 America/New_York (30 minutes after `final-selection-engine`). Two-pass Gemini deep-research loop selects THE single strongest idea and produces a founder-grade memo.

## Pipeline

```
Read Finalized (last 3-4 days, ~10 ideas)
  └─ Pass H1 (Selector + Research Planner)
        Picks THE single best idea + 3-5 research angles
        ↓
        Pass H2 (Deep Synthesis)
        Founder memo: why better, why build, build difficulty, monetisation,
        market size, problem solved, common apps + weaknesses, what's missing,
        why build another, why strongest, why the best, references.
        ↓
       ├─ Notion: presentation-quality page (12 sections, callouts, quotes, refs)
       ├─ Sheets: "One and Only Idea" tab (1 row, 16 columns)
       └─ Telegram: "💎 The One and Only Idea is ready"
```

## Why two passes?

A single Gemini call tends to produce shallower output. Splitting into a Selector + Synthesizer loop gives Pass H1 room to think purely about ranking, and Pass H2 room to deep-dive without juggling selection logic. Total runtime: ~3-4 min on Gemini Pro, well under the n8n 5-min cap. On Flash it runs in ~1-2 min.

See sibling repos for setup pattern.
