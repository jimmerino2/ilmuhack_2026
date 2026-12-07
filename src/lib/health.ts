import { isMock } from "@/lib/ai/provider";
import { sttIsMock } from "@/lib/ai/transcribe";
import { ttsIsMock, ttsProviders } from "@/lib/ai/tts";
import * as store from "./store";
import { isLive } from "./whatsapp";

// GET /api/health (public). No secrets: only which providers are live and whether the store answers.
export async function health() {
  const driver = process.env.STORE_DRIVER === "redis" ? "redis" : "file";
  let storeOk = true;
  let storeError: string | undefined;
  try {
    await store.getById("stall-profile", "profile"); // one cheap read (HGET on redis)
  } catch (e) {
    storeOk = false;
    storeError = e instanceof store.StoreConfigError ? e.message : "store unreachable";
  }
  return {
    ok: storeOk,
    store: { driver, ok: storeOk, ...(storeError && { error: storeError }) },
    mock: { llm: isMock(), stt: sttIsMock(), tts: ttsIsMock(), whatsapp: !isLive() },
    ttsProviders: ttsProviders(),
  };
}
