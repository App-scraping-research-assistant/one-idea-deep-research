/**
 * <summary>
 * Minimal Telegram Bot helper. Sends a Markdown-formatted message to a
 * given chat using the public Bot API. No third-party dependency required.
 * </summary>
 */

/**
 * <summary>Sends a markdown-formatted message via Telegram Bot API.</summary>
 * <param name="text">Message body (Markdown).</param>
 * <param name="chatId">Override env TELEGRAM_CHAT_ID for one-off messages.</param>
 */
export async function sendTelegram(text: string, chatId?: string): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const cid = chatId || process.env.TELEGRAM_CHAT_ID;
  if (!token || !cid) throw new Error("TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID are required");
  const url = `https://api.telegram.org/bot${token}/sendMessage`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: cid,
      text,
      parse_mode: "Markdown",
      disable_web_page_preview: false,
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Telegram API error ${res.status}: ${body}`);
  }
}
