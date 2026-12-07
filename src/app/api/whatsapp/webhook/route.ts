import { createHmac, timingSafeEqual } from "node:crypto";
import { after } from "next/server";
import { handleWebhookPayload } from "@/lib/whatsappFlow";

// AI / TTS / WhatsApp calls can take tens of seconds; the default Vercel limit is too short.
export const maxDuration = 60;

// Meta verification handshake. Returns plain text, not the JSON envelope.
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const expected = process.env.WA_VERIFY_TOKEN;
  if (expected && q.get("hub.mode") === "subscribe" && q.get("hub.verify_token") === expected) {
    return new Response(q.get("hub.challenge") ?? "", { status: 200 });
  }
  return new Response("Forbidden", { status: 403 });
}

// x-hub-signature-256 is checked only when WA_APP_SECRET is set (optional per API_SPEC §1).
function signatureOk(raw: string, header: string | null): boolean {
  const secret = process.env.WA_APP_SECRET;
  if (!secret) return true;
  const expected = Buffer.from("sha256=" + createHmac("sha256", secret).update(raw).digest("hex"));
  const given = Buffer.from(header ?? "");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

// Always 200 and fast (AGENTS.md rule 9): the work runs after the response is sent.
export async function POST(req: Request) {
  try {
    const raw = await req.text();
    if (!signatureOk(raw, req.headers.get("x-hub-signature-256"))) {
      console.warn("[webhook] bad signature, ignored");
    } else {
      const payload: unknown = JSON.parse(raw);
      after(() => handleWebhookPayload(payload).catch((e) => console.error("[webhook] failed", e)));
    }
  } catch (e) {
    console.error("[webhook] bad request", e);
  }
  return new Response("OK", { status: 200 });
}
