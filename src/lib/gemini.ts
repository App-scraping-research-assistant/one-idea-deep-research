/**
 * <summary>
 * Gemini helper using Google Cloud Vertex AI. Provides a single `runGemini`
 * function that takes a prompt and returns the generated text. Includes a
 * resilient JSON parser (`parseGeminiJSON`) that handles common malformed
 * outputs (markdown fences, trailing commas, stray characters).
 * </summary>
 *
 * <remarks>
 * Auth uses Application Default Credentials. The Vertex SDK reads
 * GOOGLE_APPLICATION_CREDENTIALS or the metadata server in GCP environments.
 * </remarks>
 */

import { VertexAI, GenerativeModel } from "@google-cloud/vertexai";

/**
 * <summary>Lazy-initialised generative model instance (singleton per process).</summary>
 */
let _model: GenerativeModel | null = null;

/**
 * <summary>Returns a memoised generative model client.</summary>
 * <returns>Vertex AI GenerativeModel</returns>
 */
function getModel(): GenerativeModel {
  if (_model) return _model;
  const project = process.env.GCP_PROJECT_ID;
  const location = process.env.GCP_REGION || "us-central1";
  const modelName = process.env.GEMINI_MODEL || "gemini-2.5-pro";
  if (!project) throw new Error("GCP_PROJECT_ID env var is required");
  const vertex = new VertexAI({ project, location });
  _model = vertex.getGenerativeModel({
    model: modelName,
    generationConfig: { temperature: 0.4, maxOutputTokens: 32768 },
  });
  return _model;
}

/**
 * <summary>Sends a prompt to Gemini and returns the raw text response.</summary>
 * <param name="prompt">The full user prompt (single string).</param>
 * <returns>Concatenated text from the first candidate's response parts.</returns>
 */
export async function runGemini(prompt: string): Promise<string> {
  const model = getModel();
  const res = await model.generateContent({
    contents: [{ role: "user", parts: [{ text: prompt }] }],
  });
  const parts = res.response.candidates?.[0]?.content?.parts || [];
  return parts.map((p) => p.text || "").join("");
}

/**
 * <summary>Strips Markdown code fences from the start and end of a string only (NOT globally).</summary>
 * <param name="raw">Raw text from Gemini that may be wrapped in ```json ... ```</param>
 * <returns>The first balanced { ... } or [ ... ] substring, or null if none found.</returns>
 */
export function extractJSON(raw: string): string | null {
  let s = String(raw || "").trim();
  if (s.startsWith("```")) s = s.replace(/^```(?:json|JSON)?\s*/, "");
  if (s.endsWith("```")) s = s.replace(/\s*```\s*$/, "");
  let start = -1;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "{" || s[i] === "[") {
      start = i;
      break;
    }
  }
  if (start < 0) return null;
  let depth = 0,
    inString = false,
    escape = false;
  for (let i = start; i < s.length; i++) {
    const c = s[i];
    if (escape) {
      escape = false;
      continue;
    }
    if (c === "\\") {
      escape = true;
      continue;
    }
    if (c === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;
    if (c === "{" || c === "[") depth++;
    else if (c === "}" || c === "]") {
      depth--;
      if (depth === 0) return s.substring(start, i + 1);
    }
  }
  return s.substring(start);
}

/**
 * <summary>Repairs common Gemini JSON typos (stray letters where { should be, trailing commas).</summary>
 * <param name="s">Possibly-malformed JSON string</param>
 * <returns>Repaired string</returns>
 */
export function repairJSON(s: string): string {
  // },\nt   "rank":   ->   },\n{   "rank":
  let out = s.replace(/(\},\s*)[a-zA-Z](\s+")/g, "$1{$2");
  // trailing commas before ] or }
  out = out.replace(/,(\s*[\]\}])/g, "$1");
  return out;
}

/**
 * <summary>Parses Gemini's text response with multiple fallback strategies.</summary>
 * <param name="text">Raw response text</param>
 * <param name="fallback">Object to return if every parse attempt fails</param>
 * <returns>Parsed object</returns>
 */
export function parseGeminiJSON<T>(text: string, fallback: T): T {
  try {
    return JSON.parse(text) as T;
  } catch {
    /* try extraction next */
  }
  const extracted = extractJSON(text);
  if (extracted) {
    try {
      return JSON.parse(extracted) as T;
    } catch {
      /* try repair next */
    }
    try {
      return JSON.parse(repairJSON(extracted)) as T;
    } catch {
      /* fallthrough */
    }
  }
  return fallback;
}
