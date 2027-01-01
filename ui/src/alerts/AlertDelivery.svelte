<script lang="ts">
  import { invoke } from "@tauri-apps/api/core";
  import Icon from "../ui/Icon.svelte";
  import { keepFocus } from "../lib/ui/modal";
  import { ALERT_SOUNDS, playAlertSound } from "../lib/alerts/alertSound";
  import { WEBHOOK_KINDS, type Webhook, type WebhookKind } from "../lib/alerts/alertCenter";

  let { sound = $bindable(), webhooks = $bindable() }: { sound: string; webhooks: Webhook[] } = $props();

  let kind = $state<WebhookKind>("discord");
  let name = $state("");
  let target = $state("");
  let chatId = $state("");
  let busy = $state(false);
  let error = $state<string | null>(null);
  let tested = $state<Record<number, string>>({});
  const spec = $derived(WEBHOOK_KINDS.find((k) => k.key === kind)!);

  function pickSound(next: string) {
    sound = next;
    playAlertSound(next);
    invoke("set_alert_sound", { sound: next }).catch((e) => (error = String(e)));
  }

  async function add(e: SubmitEvent) {
    e.preventDefault();
    if (busy) return;
    const refocus = keepFocus();
    busy = true;
    error = null;
    try {
      webhooks = await invoke<Webhook[]>("add_webhook", { kind, name, target, chatId });
      name = target = chatId = "";
    } catch (err) {
      error = String(err);
    } finally {
      busy = false;
      refocus();
    }
  }

  async function remove(id: number) {
    try {
      webhooks = await invoke<Webhook[]>("delete_webhook", { id });
      const { [id]: _, ...kept } = tested;
      tested = kept;
    } catch (err) {
      error = String(err);
    }
  }

  async function test(id: number) {
    tested = { ...tested, [id]: "Sending…" };
    try {
      await invoke("test_webhook", { id });
      if (id in tested) tested = { ...tested, [id]: "Sent" };
    } catch (err) {
      if (id in tested) tested = { ...tested, [id]: `Failed: ${err}` };
    }
  }
</script>

<section class="alert-set" aria-label="Alert sound">
  <h3>Sound</h3>
  <div class="row">
    <select aria-label="Alert sound" value={sound} onchange={(e) => pickSound(e.currentTarget.value)}>
      {#each ALERT_SOUNDS as s (s.key)}<option value={s.key}>{s.label}</option>{/each}
    </select>
    <button type="button" class="btn icon" title="Preview the sound" aria-label="Preview the sound" disabled={sound === "none"} onclick={() => playAlertSound(sound)}><Icon name="play" /></button>
  </div>
  <p class="hint">Played by tickr when an alert fires, on top of the system notification. Silent during Do not disturb.</p>
</section>

<section class="alert-set" aria-label="Webhooks">
  <h3>Webhooks</h3>
  <form onsubmit={add}>
    <select aria-label="Webhook service" bind:value={kind} disabled={busy}>
      {#each WEBHOOK_KINDS as k (k.key)}<option value={k.key}>{k.label}</option>{/each}
    </select>
    <input class="name" aria-label="Webhook name" placeholder="Name (optional)" maxlength="40" bind:value={name} disabled={busy} />
    <input class="target" type="password" autocomplete="off" spellcheck="false" aria-label={spec.target} placeholder={spec.target} bind:value={target} disabled={busy} />
    {#if spec.chat}<input class="name" aria-label="Telegram chat id" placeholder="Chat id or @channel" spellcheck="false" bind:value={chatId} disabled={busy} />{/if}
    <button class="btn primary" type="submit" disabled={busy || !target.trim()}>Add webhook</button>
  </form>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  <p class="hint">Every alert that fires is also posted to these. URLs and tokens are kept in tickr's private .env.local file next to your Alpaca keys, not in settings or backups. A failed post never blocks the desktop notification.</p>
  {#if webhooks.length}
    <ul aria-label="Saved webhooks">
      {#each webhooks as w (w.id)}
        <li>
          <span class="details"><strong>{w.name}</strong> <span class="muted">{WEBHOOK_KINDS.find((k) => k.key === w.kind)?.label}{w.chat_id ? ` · ${w.chat_id}` : ""}</span>
            {#if tested[w.id]}<span class="muted" role="status">{tested[w.id]}</span>{/if}</span>
          <button type="button" class="btn" onclick={() => test(w.id)}>Send test</button>
          <button type="button" class="btn icon danger" title="Remove webhook" aria-label={`Remove ${w.name} webhook`} onclick={() => remove(w.id)}><Icon name="trash" /></button>
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  section { margin-bottom: 16px; }
  .row, form { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-bottom: 6px; }
  .name { width: 150px; }
  .target { flex: 1; min-width: 200px; }
  .hint { max-width: 640px; line-height: 1.5; margin: 0; }
</style>
