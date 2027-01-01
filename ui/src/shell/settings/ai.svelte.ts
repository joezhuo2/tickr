import { invoke } from "@tauri-apps/api/core";
import { aiReady, hasFixedUrl } from "../../lib/aiAssist";
import { AI_FEATURES, type AiConfig, type AiTestResult } from "../../lib/types";
import type { Sections } from "./sections";

export function createAi(s: Sections) {
  let ai = $state<AiConfig>({ enabled: true, provider: "openai_compatible", base_url: "", model: "", news_model: "", events_model: "", ask_model: "", why_model: "", strategist_model: "", optimizer_model: "", audit_model: "", api_key: "", has_key: false });
  let aiStatus = $state<{ text: string; ok: boolean } | null>(null);
  let aiTesting = $state(false);
  let aiResults = $state<AiTestResult[]>([]);

  async function clearAiKey() {
    try {
      await invoke("clear_ai_key");
      ai.api_key = "";
      ai.has_key = false;
      aiStatus = { ok: true, text: "API key cleared." };
    } catch (e) {
      aiStatus = { ok: false, text: String(e) };
    }
  }

  async function saveAi() {
    try {
      await invoke("set_ai_config", { prefs: ai });
      if (ai.api_key.trim()) ai.has_key = true;
      ai.api_key = "";
      aiStatus = {
        ok: true,
        text:
          AI_FEATURES.some((f) => (f.id !== "news" || ai.enabled) && !aiReady(ai, f.id))
            ? hasFixedUrl(ai.provider) ? "Saved. A model is needed to use AI." : "Saved. Base URL and a model are needed to use AI."
            : ai.enabled
              ? "Saved."
              : "Saved. News uses keyword tone.",
      };
      await s.connections.load();
      return true;
    } catch (e) {
      aiStatus = { ok: false, text: String(e) };
      return false;
    }
  }

  async function testAi() {
    aiTesting = true;
    aiResults = [];
    try {
      if (!await saveAi()) return;
      aiResults = await invoke<AiTestResult[]>("test_ai");
    } catch (e) {
      aiStatus = { ok: false, text: String(e) };
    } finally {
      aiTesting = false;
      await s.connections.load();
    }
  }

  function load() {
    invoke<AiConfig>("get_ai_config").then((c) => (ai = c)).catch(console.warn);
  }

  return {
    get config() { return ai; },
    get status() { return aiStatus; },
    get testing() { return aiTesting; },
    get results() { return aiResults; },
    clearKey: clearAiKey,
    save: saveAi,
    test: testAi,
    load,
  };
}
