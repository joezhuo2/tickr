<script lang="ts">
  import type { DataProvider, Quote } from "./lib/types";
  import { sourceName, type Segment, type Status } from "./lib/freshness";
  import { invoke } from "@tauri-apps/api/core";

  let {
    quote,
    dataProvider,
    error = null,
    status,
    quoteLabel,
    chartLabel,
    delayText,
    settingsOn,
    onsettings,
    changelogOn = false,
    onchangelog,
    alertsOn = false,
    alertsTitle = "Alerts",
    onalerts,
    refreshing,
    refreshStatus,
    onrefresh,
  }: {
    /** Set by the backend when the saved hotkey could not be registered. */
    error?: string | null;
    quote: Quote | null;
    dataProvider: DataProvider;
    status: Status;
    quoteLabel: Segment | null;
    chartLabel: Segment | null;
    delayText: string | null;
    settingsOn: boolean;
    onsettings: () => void;
    changelogOn?: boolean;
    onchangelog: () => void;
    alertsOn?: boolean;
    alertsTitle?: string;
    onalerts?: () => void;
    refreshing: boolean;
    refreshStatus: { text: string; error: boolean } | null;
    onrefresh: () => void;
  } = $props();
  const source = $derived(quote?.source ?? "yahoo");
  const sourceLabel = $derived(source === "yahoo"
    ? dataProvider.provider === "alpaca" && /^[A-Z]{1,5}$/.test(quote?.symbol ?? "") ? "Yahoo (fallback)" : dataProvider.stream.kind === "off" ? "Yahoo" : `Yahoo · ${dataProvider.stream.kind}`
    : `${sourceName(source)} · ${dataProvider.stream.kind}`);
  const detail = $derived([quoteLabel?.text, chartLabel?.text, sourceLabel, delayText].filter(Boolean).join(" · "));
</script>

<footer>
  <button class="gear" class:on={settingsOn} aria-pressed={settingsOn} title="Settings" aria-label="Settings" onclick={onsettings}>
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="3" />
      <path
        d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"
      />
    </svg>
  </button>
  <button class="gear log" class:on={changelogOn} aria-pressed={changelogOn} title="Changelog" aria-label="Changelog" onclick={onchangelog}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h9l4 4v14H6zM14 3v5h5M9.5 12.5h6M9.5 16.5h6" /></svg>
  </button>
  <button class="gear bell" class:on={alertsOn} aria-pressed={alertsOn} title={alertsTitle} aria-label="Alerts" disabled={!onalerts} onclick={() => onalerts?.()}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0" /></svg>
  </button>
  <button class="link credit" onclick={() => invoke("open_logo_credit").catch(console.warn)}>Logos by Elbstream</button>
  {#if error}<span class="error" title={error}>{error}</span>{/if}
  <button class="refresh" class:spinning={refreshing} title="Refresh" aria-label="Refresh" disabled={refreshing} onclick={onrefresh}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.3-5.6M20 4v5h-5" /></svg>
  </button>
  {#if refreshStatus}<span role="status" class:error={refreshStatus.error} title={refreshStatus.error ? refreshStatus.text : undefined}>{refreshStatus.text}</span>{/if}
  <span class="source" title={dataProvider.stream.message ? `${detail}. ${dataProvider.stream.message}` : detail}>
    {#if quoteLabel}<span class:stale={quoteLabel.stale}>{quoteLabel.text}</span> · {/if}
    {#if chartLabel}<span class:stale={chartLabel.stale}>{chartLabel.text}</span> · {/if}
    {sourceLabel}{#if delayText}{" "}· {delayText}{/if}
  </span>
  <span class="status {status.kind}" title={status.text}><i></i>{status.text}</span>
</footer>

<style>
  footer {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 12px;
    border-top: 1px solid var(--faint);
    background: var(--surface);
    font-size: 12px;
    flex: none;
  }
  .gear {
    width: 22px;
    height: 22px;
    padding: 3px;
    border: 0;
    border-radius: 5px;
    background: none;
    color: var(--muted);
    cursor: pointer;
    transition:
      background-color var(--motion-fast) var(--ease-out),
      color var(--motion-fast) var(--ease-out);
  }
  .gear:hover,
  .gear.on {
    background: var(--bg);
    color: var(--text);
  }
  .gear.on:not(.bell, .log) svg {
    transform: rotate(45deg);
  }
  .bell:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .gear svg {
    width: 100%;
    height: 100%;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
    transition: transform var(--motion-slow) var(--ease-out);
  }
  .link {
    background: none;
    border: 0;
    color: var(--accent);
    cursor: pointer;
    padding: 0;
  }
  /* Elbstream's free tier asks for a visible link of at least 12 pt. */
  .credit {
    font-size: 12pt;
    color: var(--muted);
    white-space: nowrap;
  }
  .credit:hover {
    color: var(--accent);
  }
  .error {
    color: var(--down);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    min-width: 0;
  }
  .refresh {
    margin-left: auto;
    width: 22px;
    height: 22px;
    padding: 3px;
    border: 0;
    border-radius: 5px;
    background: none;
    color: var(--muted);
    cursor: pointer;
  }
  .refresh:hover {
    background: var(--bg);
    color: var(--text);
  }
  .refresh svg {
    width: 100%;
    height: 100%;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .refresh.spinning svg {
    animation: spin 0.8s linear infinite;
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
  .source {
    color: var(--muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    min-width: 0;
  }
  .error + .source {
    flex-shrink: 1000;
  }
  .source .stale {
    color: var(--warn-text);
  }
  .status {
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--muted);
    white-space: nowrap;
    flex: none;
  }
  .status i {
    width: 7px;
    height: 7px;
    border-radius: 50%;
  }
  .live i {
    background: var(--up);
  }
  .delayed i {
    background: var(--accent);
  }
  .stale i {
    background: var(--session);
  }
  .offline i {
    background: var(--down);
  }
  .loading i,
  .recent i,
  .closed i,
  .unknown i {
    background: var(--flat);
  }
  @media (prefers-reduced-motion: reduce) {
    .refresh.spinning svg {
      animation-duration: 2.4s;
    }
  }
</style>
