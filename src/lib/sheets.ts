/**
 * <summary>
 * Google Sheets helper. Wraps the official `googleapis` client to provide
 * read / append / update operations for the Deep Research spreadsheet.
 * </summary>
 *
 * <remarks>
 * Uses a Google service account for authentication (no user OAuth needed).
 * Set GOOGLE_APPLICATION_CREDENTIALS to the path of the service-account JSON
 * key file, or rely on Application Default Credentials in a Google Cloud
 * environment.
 * </remarks>
 */

import { google, sheets_v4 } from "googleapis";

/**
 * <summary>Lazy-initialised Sheets v4 client (singleton per process).</summary>
 */
let _sheetsClient: sheets_v4.Sheets | null = null;

/**
 * <summary>Returns a memoised Sheets v4 client authenticated with ADC.</summary>
 * <returns>googleapis sheets_v4.Sheets client</returns>
 */
export async function getSheetsClient(): Promise<sheets_v4.Sheets> {
  if (_sheetsClient) return _sheetsClient;
  const auth = new google.auth.GoogleAuth({
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });
  const authClient = await auth.getClient();
  _sheetsClient = google.sheets({ version: "v4", auth: authClient as never });
  return _sheetsClient;
}

/**
 * <summary>Reads all rows from a sheet tab and returns them as an array of objects keyed by header.</summary>
 * <param name="spreadsheetId">Google Sheet document id</param>
 * <param name="tabName">Name of the tab (e.g. "Staging")</param>
 * <returns>Array of row objects, e.g. [{ Date: "2026-04-29", Idea: "...", ... }, ...]</returns>
 */
export async function readTab(
  spreadsheetId: string,
  tabName: string,
): Promise<Record<string, string>[]> {
  const sheets = await getSheetsClient();
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `'${tabName}'`,
  });
  const values = res.data.values || [];
  if (values.length === 0) return [];
  const [headers, ...rows] = values;
  return rows.map((r) => {
    const obj: Record<string, string> = {};
    headers.forEach((h, i) => {
      obj[String(h)] = String(r[i] ?? "");
    });
    return obj;
  });
}

/**
 * <summary>Appends rows (array of objects) to a sheet tab using its existing header row.</summary>
 * <param name="spreadsheetId">Google Sheet document id</param>
 * <param name="tabName">Tab name (e.g. "App Ideas")</param>
 * <param name="rows">Array of row objects keyed by column name</param>
 */
export async function appendRows(
  spreadsheetId: string,
  tabName: string,
  rows: Record<string, unknown>[],
): Promise<void> {
  if (rows.length === 0) return;
  const sheets = await getSheetsClient();
  // Read header row to determine column order
  const headerRes = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `'${tabName}'!A1:1`,
  });
  const headers = (headerRes.data.values?.[0] || []).map(String);
  const matrix = rows.map((row) => headers.map((h) => row[h] ?? ""));
  await sheets.spreadsheets.values.append({
    spreadsheetId,
    range: `'${tabName}'`,
    valueInputOption: "RAW",
    insertDataOption: "INSERT_ROWS",
    requestBody: { values: matrix as unknown[][] },
  });
}

/**
 * <summary>Updates specific cells (e.g. flipping `processed` to TRUE for a known set of row ids).</summary>
 * <param name="spreadsheetId">Sheet id</param>
 * <param name="tabName">Tab name</param>
 * <param name="updates">Per-row updates: row index (1-based, including header), column letter, value</param>
 */
export async function updateCells(
  spreadsheetId: string,
  tabName: string,
  updates: { row: number; column: string; value: string }[],
): Promise<void> {
  if (updates.length === 0) return;
  const sheets = await getSheetsClient();
  await sheets.spreadsheets.values.batchUpdate({
    spreadsheetId,
    requestBody: {
      valueInputOption: "RAW",
      data: updates.map((u) => ({
        range: `'${tabName}'!${u.column}${u.row}`,
        values: [[u.value]],
      })),
    },
  });
}
