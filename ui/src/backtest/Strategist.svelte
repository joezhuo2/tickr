<script lang="ts">
  import { invoke } from "@tauri-apps/api/core";
  import ThinkingOrb from "../ui/ThinkingOrb.svelte";
  import { AI_OFF_HINT, aiReady, type AiConfigLike, type AiReply } from "../lib/aiAssist";
  import { keepDraft, readDraft } from "../lib/backtest/draft.svelte";
  import { saveStrategy, strategies } from "../lib/backtest/strategyLib.svelte";
  import { savedRuns } from "../lib/backtest/aiOptimize";
  import { runLog } from "../lib/backtest/runLog.svelte";
  import { capMessages, cardParams, MAX_MESSAGE, parseStrategist, riskReward, sizeText, strategistPrompt, strategistUser, withCardParam, type ChatMsg, type StrategyCard, readMessages } from "../lib/backtest/strategist";

  let { symbol = "", interval, busy = false, onrun }: {
    symbol?: string;
    interval?: string;
    busy?: boolean;
    onrun: (card: StrategyCard) => string | null;
  } = $props();

  const CHAT_KEY = "tickr.strategistChat";
  const stored = readDraft(CHAT_KEY);
  let msgs = $state<ChatMsg[]>(readMessages(stored.msgs));
  let text = $state(typeof stored.text === "string" ? stored.text : "");
  keepDraft(CHAT_KEY, () => (msgs.length || text ? { msgs, text } : null));
  let asking = $state(false);
  let step = $state("");
  let error = $state<string | null>(null);
  let ready = $state<boolean | null>(null);
  let editing = $state<number | null>(null);
  let notes = $state<Record<number, string>>({});
  let thread = $state<HTMLElement | undefined>();

  $effect(() => {
    invoke<AiConfigLike>("get_ai_config").then((c) => (ready = aiReady(c, "strategist")), () => (ready = false));
  });

  $effect(() => {
    if (msgs.length && thread) thread.scrollTop = thread.scrollHeight;
  });

  function pastRuns(): string {
    const keys = ["entry", "exit", "side", "stop_pct", "target_pct"];
    return savedRuns(runLog.list.filter((r) => r.symbol === symbol && r.mode === "rules"), { sharpe: 1 }, (r) => keys.map((k) => `${k}=${JSON.stringify(r.params[k] ?? null)}`).join("; "), 5);
  }

  async function send(e: SubmitEvent) {
    e.preventDefault();
    const q = text.trim();
    if (!q || asking || !ready) return;
    const history = $state.snapshot(msgs) as ChatMsg[];
    msgs = capMessages([...msgs, { role: "user", text: q }]);
    text = "";
    asking = true;
    error = null;
    editing = null;
    notes = {};
    step = `Sent your message${history.length ? " and the chat so far" : ""} with ${symbol || "the chart symbol"}${interval ? ` (${interval})` : ""}; waiting on the model to draft a strategy card…`;
    try {
      const r = await invoke<AiReply>("ai_ask", { feature: "strategist", system: strategistPrompt(), user: strategistUser(history, q, { symbol, interval }, pastRuns()) });
      const p = parseStrategist(r.content, symbol);
      const reply: ChatMsg = p.ok ? { role: "assistant", text: p.value.text, card: p.value.card, thinking: r.thinking } : { role: "assistant", text: "", card: null, error: p.error, thinking: r.thinking };
      msgs = capMessages([...msgs, reply]);
    } catch (err) {
      error = String(err);
    } finally {
      asking = false;
    }
  }

  function reset() {
    msgs = [];
    error = null;
    editing = null;
    notes = {};
  }

  function setCard(i: number, c: StrategyCard) {
    const m = msgs[i];
    if (m.role === "assistant") m.card = c;
  }

  function numberOf(e: Event): number | null {
    const v = (e.currentTarget as HTMLInputElement).value;
    return v === "" || !Number.isFinite(Number(v)) ? null : Number(v);
  }

  function run(i: number, c: StrategyCard) {
    const bad = onrun($state.snapshot(c) as StrategyCard);
    notes[i] = bad ?? "Running on the backtest form above";
  }

  function save(i: number, c: StrategyCard) {
    const { entry, exit, entry_stop, side, short_entry, short_exit, stop_pct, target_pct, sizing } = $state.snapshot(c) as StrategyCard;
    const id = saveStrategy({ name: c.name, symbol: c.instrument, mode: "rules", rules: { entry, exit, entry_stop, side, short_entry, short_exit, stop_pct, target_pct, sizing }, stage: "build" });
    notes[i] = `Saved as ${strategies.list.find((s) => s.id === id)?.name ?? c.name}`;
  }
</script>

<section class="strategist" aria-label="AI Strategist">
  <div class="top">
    <h3>AI Strategist</h3>
    {#if msgs.length}<button type="button" class="btn" onclick={reset} disabled={asking}>New chat</button>{/if}
  </div>
  {#if msgs.length}
    <div class="thread" bind:this={thread} role="log" aria-label="Strategist chat" aria-live="polite">
      {#each msgs as m, i (i)}
        {#if m.role === "user"}
          <p class="bubble user">{m.text}</p>
        {:else}
          <div class="bubble bot">
            {#if m.thinking}<details class="thinking"><summary>Thinking</summary><p>{m.thinking}</p></details>{/if}
            {#if m.text}<p>{m.text}</p>{/if}
            {#if m.error}<p class="error" role="alert">AI reply rejected: {m.error}. Ask for a fix.</p>{/if}
            {#if m.card}
              {@const c = m.card}
              {@const edit = editing === i}
              <div class="card" role="group" aria-label={`Strategy card: ${c.name}`}>
                <strong>{c.name}</strong>
                <dl>
                  <dt>Instrument</dt><dd>{c.instrument || "chart symbol"}{#if c.instrument && symbol && c.instrument !== symbol} <span class="muted">(runs on the current chart symbol, {symbol})</span>{/if}</dd>
                  <dt>Side</dt><dd>{c.side === "both" ? "Long and short" : c.side === "short" ? "Short" : "Long"}</dd>
                  <dt>Entry</dt><dd><code>{c.entry}</code>{#if c.entry_stop}{" "}through <code>{c.entry_stop}</code>{/if}</dd>
                  <dt>Exit</dt><dd>{#if c.exit}<code>{c.exit}</code>{:else}<span class="muted">none</span>{/if}</dd>
                  {#if c.side === "both"}
                    <dt>Short entry</dt><dd><code>{c.short_entry}</code></dd>
                    {#if c.short_exit}<dt>Short exit</dt><dd><code>{c.short_exit}</code></dd>{/if}
                  {/if}
                  {#if cardParams(c).length}
                    <dt>Parameters</dt>
                    <dd class="params">
                      {#each cardParams(c) as p (p.id)}
                        {#if edit}
                          <label>{p.label} <input type="number" min="0" step="any" value={p.value} onchange={(e) => { const v = numberOf(e); if (v != null) setCard(i, withCardParam(c, p.id, v)); }} /></label>
                        {:else}
                          <span>{p.label}</span>
                        {/if}
                      {/each}
                    </dd>
                  {/if}
                  <dt>Stop</dt>
                  <dd>{#if edit}<input type="number" min="0" max="100" step="any" placeholder="none" aria-label="Stop-loss %" value={c.stop_pct ?? ""} oninput={(e) => { const v = numberOf(e); if (v != null) c.stop_pct = v; }} onchange={(e) => (c.stop_pct = numberOf(e))} /> %{:else}{c.stop_pct != null ? `${c.stop_pct}%` : "none"}{/if}</dd>
                  <dt>Target</dt>
                  <dd>{#if edit}<input type="number" min="0" max="100" step="any" placeholder="none" aria-label="Take-profit %" value={c.target_pct ?? ""} oninput={(e) => { const v = numberOf(e); if (v != null) c.target_pct = v; }} onchange={(e) => (c.target_pct = numberOf(e))} /> %{:else}{c.target_pct != null ? `${c.target_pct}%` : "none"}{/if}</dd>
                  <dt>Risk : reward</dt><dd>{riskReward(c)}</dd>
                  <dt>Size</dt>
                  <dd>{#if edit}<input type="number" min="0" step="any" aria-label="Position size" value={c.sizing.value} oninput={(e) => { const v = numberOf(e); if (v != null) c.sizing.value = v; }} /> {c.sizing.mode === "percent" ? "% of equity" : c.sizing.mode === "cash" ? "per trade" : "shares"}{:else}{sizeText(c.sizing)}{/if}</dd>
                </dl>
                {#if c.rationale}<p class="muted">{c.rationale}</p>{/if}
                <div class="actions">
                  <button type="button" class="btn primary" disabled={busy} onclick={() => run(i, c)}>Run backtest</button>
                  <button type="button" class="btn" aria-pressed={edit} onclick={() => (editing = edit ? null : i)}>{edit ? "Done" : "Edit params"}</button>
                  <button type="button" class="btn" onclick={() => save(i, c)}>Save</button>
                  {#if notes[i]}<span class="muted" role="status">{notes[i]}</span>{/if}
                </div>
              </div>
            {/if}
          </div>
        {/if}
      {/each}
      {#if asking}<p class="bubble bot muted wait"><ThinkingOrb state="composing" size={32} label="Composing a strategy" /> {step}</p>{/if}
    </div>
  {/if}
  <form onsubmit={send} aria-label="Ask the AI Strategist">
    <input aria-label="Message the AI Strategist" title={ready === false ? AI_OFF_HINT : "Describe a strategy or ask for changes"} placeholder="e.g. mean reversion on RSI with a 2:1 reward, 5% per trade" maxlength={MAX_MESSAGE} bind:value={text} disabled={!ready || asking} />
    <button type="submit" class="btn" disabled={!ready || asking || !text.trim()}>{asking ? "Asking…" : "Send"}</button>
    {#if ready === false}<span class="muted">{AI_OFF_HINT}</span>{/if}
    {#if error}<span class="error" role="alert">{error}</span>{/if}
  </form>
</section>

<style>
  .strategist { margin: 8px 0; }
  .top { display: flex; align-items: center; gap: 8px; }
  h3 { margin: 10px 0 4px; font-size: 12px; font-weight: 600; }
  .thread { display: flex; flex-direction: column; gap: 6px; max-height: 420px; overflow: auto; overscroll-behavior: contain; padding: 4px 0; }
  .bubble { margin: 0; padding: 6px 9px; border-radius: 8px; max-width: 85%; white-space: pre-wrap; }
  .bubble p { margin: 2px 0; }
  .user { align-self: flex-end; background: var(--surface); border: 1px solid var(--faint); }
  .bot { align-self: flex-start; border: 1px solid var(--faint); }
  .wait { display: flex; align-items: center; gap: 8px; white-space: normal; }
  .thinking { color: var(--muted); white-space: pre-wrap; }
  .thinking summary { cursor: pointer; }
  .card { display: flex; flex-direction: column; gap: 4px; margin-top: 4px; white-space: normal; }
  dl { display: grid; grid-template-columns: max-content 1fr; gap: 2px 10px; margin: 0; }
  dt { color: var(--muted); }
  dd { margin: 0; }
  .params { display: flex; flex-wrap: wrap; gap: 4px 10px; }
  code { font-family: ui-monospace, monospace; }
  .actions, form { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; }
  form { margin: 6px 0 0; }
  form input { flex: 1; min-width: 200px; max-width: 460px; }
  label { display: flex; align-items: center; gap: 4px; color: var(--muted); }
  input { font: inherit; color: var(--text); background: var(--surface); border: 1px solid var(--faint); border-radius: 6px; padding: 3px 7px; }
  input[type="number"] { width: 70px; }
  input:disabled { opacity: 0.5; cursor: default; }
  .muted { color: var(--muted); }
  .error { color: var(--down); }
</style>
