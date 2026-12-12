import fs from "node:fs";
import path from "node:path";

function loadEnvFileIfPresent(fileName: string): void {
  const filePath = path.resolve(process.cwd(), fileName);
  if (!fs.existsSync(filePath)) {
    return;
  }

  const content = fs.readFileSync(filePath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) {
      continue;
    }

    const eqIdx = line.indexOf("=");
    if (eqIdx <= 0) {
      continue;
    }

    const key = line.slice(0, eqIdx).trim();
    let value = line.slice(eqIdx + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (!(key in process.env) || !process.env[key]) {
      process.env[key] = value;
    }
  }
}

async function main(): Promise<void> {
  loadEnvFileIfPresent(".env.local");
  loadEnvFileIfPresent(".env");

  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim() ?? "";
  const webhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim() ?? "";
  const appUrlRaw =
    process.env.APP_URL?.trim() ||
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    "";

  if (!botToken) {
    console.error("Error: TELEGRAM_BOT_TOKEN is missing.");
    process.exit(1);
  }
  if (!webhookSecret) {
    console.error("Error: TELEGRAM_WEBHOOK_SECRET is missing.");
    process.exit(1);
  }
  if (!appUrlRaw) {
    console.error("Error: APP_URL (or NEXT_PUBLIC_APP_URL) is missing.");
    process.exit(1);
  }

  const normalizedAppUrl = appUrlRaw.replace(/\/+$/, "");
  const webhookUrl = `${normalizedAppUrl}/api/telegram/webhook`;

  if (!webhookUrl.startsWith("https://")) {
    console.error(
      `Error: Telegram requires an HTTPS webhook URL, got: ${webhookUrl}`,
    );
    process.exit(1);
  }

  let response: Response;
  try {
    response = await fetch(
      `https://api.telegram.org/bot${botToken}/setWebhook`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          url: webhookUrl,
          secret_token: webhookSecret,
          allowed_updates: ["message", "callback_query"],
        }),
      },
    );
  } catch {
    console.error("Error: Network request to Telegram setWebhook failed.");
    process.exit(1);
  }

  const payload = (await response.json()) as {
    ok?: boolean;
    description?: string;
  };

  if (!response.ok || !payload.ok) {
    console.error(
      `Error: Telegram setWebhook failed (HTTP ${response.status}): ${payload.description ?? "Unknown error"}`,
    );
    process.exit(1);
  }

  console.log(`Telegram webhook registered: ${webhookUrl}`);
  console.log(`Allowed updates: ["message", "callback_query"]`);
}

main();
