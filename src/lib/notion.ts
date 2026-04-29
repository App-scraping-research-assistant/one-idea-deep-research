/**
 * <summary>
 * Notion helper. Wraps `@notionhq/client` for database schema lookups and
 * page creation. Includes a small block builder DSL (h1/h2/h3/para/bullet/
 * callout/quote/divider) used by every workflow's "build Notion payload"
 * step.
 * </summary>
 */

import { Client } from "@notionhq/client";

/**
 * <summary>Lazy-initialised Notion client (singleton per process).</summary>
 */
let _notion: Client | null = null;

/**
 * <summary>Returns a memoised Notion client using NOTION_API_KEY.</summary>
 */
export function getNotion(): Client {
  if (_notion) return _notion;
  const key = process.env.NOTION_API_KEY;
  if (!key) throw new Error("NOTION_API_KEY env var is required");
  _notion = new Client({ auth: key });
  return _notion;
}

/**
 * <summary>Looks up the title-property name dynamically (Notion DBs always have exactly one).</summary>
 * <param name="databaseId">Notion DB id</param>
 * <returns>The name of the property whose type is "title" (e.g. "Name", "Idea", etc.)</returns>
 */
export async function getTitleProp(databaseId: string): Promise<string> {
  const notion = getNotion();
  const db = await notion.databases.retrieve({ database_id: databaseId });
  const props = (db as unknown as { properties: Record<string, { type: string }> }).properties;
  for (const k in props) if (props[k].type === "title") return k;
  return "Name";
}

/* ---------- Block builder DSL ---------- */

/**
 * <summary>Splits long strings into Notion-safe 1900-char chunks.</summary>
 */
function chunk(s: string, max = 1900): string[] {
  s = String(s || "");
  if (s.length === 0) return [""];
  const out: string[] = [];
  for (let i = 0; i < s.length; i += max) out.push(s.slice(i, i + max));
  return out;
}

/**
 * <summary>Wraps a string into Notion rich_text spans.</summary>
 */
export function rt(text: string): { type: "text"; text: { content: string } }[] {
  return chunk(text).map((c) => ({ type: "text" as const, text: { content: c } }));
}

export const h1 = (t: string) => ({ object: "block", type: "heading_1", heading_1: { rich_text: rt(t) } });
export const h2 = (t: string) => ({ object: "block", type: "heading_2", heading_2: { rich_text: rt(t) } });
export const h3 = (t: string) => ({ object: "block", type: "heading_3", heading_3: { rich_text: rt(t) } });
export const para = (t: string) => ({ object: "block", type: "paragraph", paragraph: { rich_text: rt(t) } });
export const bullet = (t: string) => ({ object: "block", type: "bulleted_list_item", bulleted_list_item: { rich_text: rt(t) } });
export const numbered = (t: string) => ({ object: "block", type: "numbered_list_item", numbered_list_item: { rich_text: rt(t) } });
export const divider = () => ({ object: "block", type: "divider", divider: {} });
export const quote = (t: string) => ({ object: "block", type: "quote", quote: { rich_text: rt(t) } });
export const callout = (emoji: string, t: string) => ({
  object: "block",
  type: "callout",
  callout: { rich_text: rt(t), icon: { type: "emoji", emoji } },
});

/**
 * <summary>Creates a Notion page in a database. Returns the new page URL.</summary>
 * <param name="databaseId">Target DB id</param>
 * <param name="titleText">Title text (placed in the title-property)</param>
 * <param name="children">Array of block builder outputs</param>
 * <param name="icon">Page icon emoji (e.g. "📔")</param>
 * <param name="coverUrl">Optional external cover image URL</param>
 * <returns>The created page's notion.so URL</returns>
 */
export async function createPage(
  databaseId: string,
  titleText: string,
  children: object[],
  icon = "📄",
  coverUrl?: string,
): Promise<string> {
  const notion = getNotion();
  const titleKey = await getTitleProp(databaseId);
  const properties: Record<string, unknown> = {};
  properties[titleKey] = { title: rt(titleText) };
  const args: {
    parent: { database_id: string };
    icon: { type: "emoji"; emoji: string };
    properties: Record<string, unknown>;
    children: object[];
    cover?: { type: "external"; external: { url: string } };
  } = {
    parent: { database_id: databaseId },
    icon: { type: "emoji", emoji: icon },
    properties,
    children: children.slice(0, 99) as object[],
  };
  if (coverUrl) args.cover = { type: "external", external: { url: coverUrl } };
  const page = (await notion.pages.create(args as never)) as unknown as { url: string };
  return page.url;
}
