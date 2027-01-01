<script lang="ts">
  import { AI_FEATURES } from "../../lib/types";
  import ThinkingOrb from "../../ui/ThinkingOrb.svelte";
  import type { Sections } from "./sections";

  let { s }: { s: Sections } = $props();
</script>

<h3>AI</h3>
<label class="row">
  <span>News analysis</span>
  <input type="checkbox" bind:checked={s.ai.config.enabled} onchange={s.ai.save} />
</label>
<label class="row">
  <span>Provider</span>
  <select class="field" bind:value={s.ai.config.provider} onchange={s.ai.save}>
    <option value="claude">Claude</option><option value="chatgpt">ChatGPT</option><option value="openai_compatible">OpenAI compatible</option>
  </select>
</label>
{#if s.ai.config.provider === "openai_compatible"}
  <label class="row">
    <span>Base URL</span>
    <input class="field" type="text" placeholder="http://localhost:11434/v1" spellcheck="false" bind:value={s.ai.config.base_url} onchange={s.ai.save} />
  </label>
{/if}
<label class="row">
  <span>Model</span>
  <input class="field" type="text" placeholder="gpt-4o-mini" spellcheck="false" bind:value={s.ai.config.model} onchange={s.ai.save} />
</label>
{#each AI_FEATURES as f (f.id)}
  <label class="row">
    <span>{f.label}</span>
    <input class="field" type="text" placeholder="Same as Model" spellcheck="false" bind:value={s.ai.config[`${f.id}_model`]} onchange={s.ai.save} />
  </label>
{/each}
<label class="row">
  <span>API key</span>
  <span class="keys">
    <input class="field" type="password" autocomplete="off" spellcheck="false" bind:value={s.ai.config.api_key} placeholder={s.ai.config.has_key ? "Key saved" : ""} onchange={s.ai.save} />
    <button class="link" disabled={!s.ai.config.has_key} onclick={(e) => { e.preventDefault(); s.ai.clearKey(); }}>Clear</button>
  </span>
</label>
<button class="link" disabled={s.ai.testing} onclick={s.ai.test}>{s.ai.testing ? "Testing…" : "Test connection"}</button>
{#if s.ai.testing}<ThinkingOrb state="connecting" label="Testing the AI connection" />{/if}
{#each s.ai.results as result (result.model)}
  <p class="hint" class:error={!result.ok}>{result.model}: {result.ok ? "OK (" + result.ms + " ms)" : result.error}</p>
{/each}
<p class:error={s.ai.status && !s.ai.status.ok} class="hint">
  {s.ai.status ? s.ai.status.text : "Claude, ChatGPT or any OpenAI-compatible endpoint. Leave a feature's model blank to use Model. Saved to .env.local; keyword tone is the fallback."}
</p>
