<script lang="ts">
  import { invoke } from "@tauri-apps/api/core";
  import { chartAlerts } from "../../lib/alerts/chartAlertStore.svelte";
  import { rr, setReward } from "../../lib/drawing/drawingDefaults.svelte";
  import type { Dots } from "../../lib/types";
  import { PREF_OPTIONS, STREAM_MS_OPTIONS } from "../../lib/ui/prefs";
  import { prefs, setPref, stream } from "../../lib/ui/prefsStore.svelte";
  import type { Workspace } from "../state/workspace.svelte";
  import type { Sections } from "./sections";

  let { app, s }: { app: Workspace; s: Sections } = $props();

  const DOTS: { id: keyof Dots; label: string }[] = [
    { id: "earnings", label: "Earnings" },
    { id: "news", label: "News" },
    { id: "analysts", label: "Analyst ratings" },
  ];

  function toggleDot(id: keyof Dots) {
    app.settings.dots = { ...app.settings.dots, [id]: !app.settings.dots[id] };
    invoke("set_dots", { dots: app.settings.dots }).catch(console.warn);
  }
  const ZONE_NAMES = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [];
</script>

{#if s.chart.group === "sessions"}
<h3>Chart sessions</h3>
<label class="row">
  <span>Extended-hours candles</span>
  <input type="checkbox" checked={app.settings.extended} onchange={(e) => app.settings.saveExtended(e.currentTarget.checked)} />
</label>
<label class="row">
  <span>Shade pre-market and after-hours</span>
  <input type="checkbox" checked={app.settings.shadeSessions} onchange={(e) => app.settings.saveShadeSessions(e.currentTarget.checked)} />
</label>
<label class="row">
  <span>Chart times</span>
  <select class="field" value={s.chart.zoneOther || (prefs.axis_zone && prefs.axis_zone !== "UTC") ? "other" : prefs.axis_zone || app.settings.timeZone} onchange={(e) => s.chart.pickZone(e.currentTarget.value)}>
    <option value="exchange">Exchange time</option><option value="local">Local time</option><option value="UTC">UTC</option><option value="other">Other time zone…</option>
  </select>
</label>
{#if s.chart.zoneOther || (prefs.axis_zone && prefs.axis_zone !== "UTC")}
<label class="row">
  <span>Time zone name</span>
  <input class="field" list="zone-names" placeholder="Europe/Berlin" aria-invalid={s.chart.zoneError} value={prefs.axis_zone === "UTC" ? "" : prefs.axis_zone} onchange={(e) => s.chart.typeZone(e.currentTarget.value)} />
  <datalist id="zone-names">{#each ZONE_NAMES as z (z)}<option value={z}></option>{/each}</datalist>
</label>
{#if s.chart.zoneError}<p class="hint">Not a known time zone. Use a name like America/Chicago or Asia/Tokyo.</p>{/if}
{/if}
<label class="row">
  <span>Session break lines</span>
  <input type="checkbox" checked={prefs.session_breaks} onchange={(e) => setPref("session_breaks", e.currentTarget.checked)} />
</label>
<p class="hint">Extended-hours candles apply to the 1D chart. The tray quote has its own extended-hours setting. Local, UTC and other zones apply to intraday candles; daily and longer candles keep exchange dates. Session break lines mark the first candle of each trading day on intraday charts.</p>
<label class="row">
  <span>Remember interval and type per symbol</span>
  <input type="checkbox" checked={prefs.symbol_memory} onchange={(e) => setPref("symbol_memory", e.currentTarget.checked)} />
</label>
<p class="hint">Opens each symbol with the candle interval and chart type it last had. Remembers the last 200 symbols.</p>
{:else if s.chart.group === "live"}
<h3>Live updates</h3>
<label class="row">
  <span>Live candles</span>
  <input type="checkbox" checked={prefs.live_candles} onchange={(e) => setPref("live_candles", e.currentTarget.checked)} />
</label>
<p class="hint">Moves the forming candle with every quote. Turn it off to draw candles only from each chart refresh.</p>
<label class="row">
  <span>Chart refresh</span>
  <select class="field" value={prefs.refresh_secs} onchange={(e) => setPref("refresh_secs", Number(e.currentTarget.value))}>
    {#each PREF_OPTIONS.refresh_secs as s (s)}<option value={s}>{s < 60 ? `Every ${s} seconds` : s === 60 ? "Every minute" : `Every ${s / 60} minutes`}</option>{/each}
  </select>
</label>
<p class="hint">How often intraday charts download fresh candles. Shorter intervals use more data requests.</p>
<label class="row">
  <span>Live update rate</span>
  <select class="field" value={stream.ms} onchange={(e) => { stream.ms = Number(e.currentTarget.value); invoke("set_stream_ms", { ms: stream.ms }).catch(console.warn); }}>
    {#each STREAM_MS_OPTIONS as ms (ms)}<option value={ms}>{ms < 1000 ? `${1000 / ms} per second` : ms === 1000 ? "Every second" : `Every ${ms / 1000} seconds`}</option>{/each}
  </select>
</label>
<p class="hint">How often streamed trades update the price and the forming candle. Applies to the Alpaca live stream; changing it reconnects the stream.</p>
{:else if s.chart.group === "limits"}
<h3>Limits</h3>
<label class="row">
  <span>Maximum candles to load</span>
  <select class="field" value={prefs.max_candles} onchange={(e) => setPref("max_candles", Number(e.currentTarget.value))}>
    {#each PREF_OPTIONS.max_candles as n (n)}<option value={n}>{n.toLocaleString()}</option>{/each}
  </select>
</label>
<p class="hint">How far back scrolling the chart can load. Backtests, replay and analysis use the candles loaded, so a higher limit reaches further back but can make the chart slower. Your data provider may hold less history than this.</p>
<label class="row">
  <span>Backtest sweep limit</span>
  <select class="field" value={prefs.sweep_runs} onchange={(e) => setPref("sweep_runs", Number(e.currentTarget.value))}>
    {#each PREF_OPTIONS.sweep_runs as n (n)}<option value={n}>{n.toLocaleString()} runs</option>{/each}
  </select>
</label>
<p class="hint">The most parameter combinations one sweep may run. Larger sweeps take longer.</p>
<label class="row">
  <span>Compare overlay limit</span>
  <select class="field" value={prefs.compare_max} onchange={(e) => setPref("compare_max", Number(e.currentTarget.value))}>
    {#each PREF_OPTIONS.compare_max as n (n)}<option value={n}>{n} symbols</option>{/each}
  </select>
</label>
<p class="hint">How many symbols Compare can overlay. Above four, line colors repeat. Lowering it keeps symbols already added.</p>
{:else if s.chart.group === "scale"}
<h3>Price scale</h3>
<label class="row">
  <span>Invert price scale</span>
  <input type="checkbox" checked={prefs.invert_scale} onchange={(e) => setPref("invert_scale", e.currentTarget.checked)} />
</label>
<label class="row">
  <span>High and low labels</span>
  <input type="checkbox" checked={prefs.hilo_labels} onchange={(e) => setPref("hilo_labels", e.currentTarget.checked)} />
</label>
<label class="row">
  <span>Bid and ask labels</span>
  <input type="checkbox" checked={prefs.bidask_labels} onchange={(e) => setPref("bidask_labels", e.currentTarget.checked)} />
</label>
<label class="row">
  <span>Bid and ask lines</span>
  <input type="checkbox" checked={prefs.bidask_lines} onchange={(e) => setPref("bidask_lines", e.currentTarget.checked)} />
</label>
<p class="hint">Bid and ask come from Coinbase for crypto and from Alpaca snapshots for US stocks (with Alpaca keys); Yahoo's chart feed has none. They show only while both are fresh and near the last price.</p>
<p class="hint">Inverting puts higher prices at the bottom. High and low labels tag the highest and lowest visible price on the axis. Pick linear, log, percent or indexed to 100 from the scale menu in the chart toolbar.</p>
<label class="row">
  <span>Adjusted prices</span>
  <input type="checkbox" checked={prefs.adjusted} onchange={(e) => setPref("adjusted", e.currentTarget.checked)} />
</label>
<p class="hint">Scales candles before each dividend so the chart shows total return, like Yahoo's adjusted close. Prices are split-adjusted either way. Applies to Yahoo charts; Alpaca, imported, practice, spread and ratio candles stay raw.</p>
<label class="row">
  <span>Grid lines</span>
  <input type="checkbox" checked={prefs.grid} onchange={(e) => setPref("grid", e.currentTarget.checked)} />
</label>
<label class="row">
  <span>Watermark</span>
  <input type="checkbox" checked={prefs.watermark} onchange={(e) => setPref("watermark", e.currentTarget.checked)} />
</label>
<p class="hint">Grid lines follow the price and time axis labels. The watermark shows the symbol and interval faintly behind the candles and is kept in saved images.</p>
{:else if s.chart.group === "drawings"}
<h3>Drawings</h3>
<label class="row">
  <span>R:R reward multiple</span>
  <input class="field" type="number" min="0.1" max="20" step="0.1" value={rr.reward} onchange={(e) => { setReward(e.currentTarget.valueAsNumber); e.currentTarget.value = String(rr.reward); }} />
</label>
<p class="hint">Target distance of the R:R drawing as a multiple of the risk. Applies to every R:R drawing.</p>
{:else if s.chart.group === "dots"}
<h3>Chart dots</h3>
{#each DOTS as d (d.id)}
  <label class="row">
    <span>{d.label}</span>
    <input type="checkbox" checked={app.settings.dots[d.id]} onchange={() => toggleDot(d.id)} />
  </label>
{/each}
{:else}
<h3>Chart alerts</h3>
<label class="row">
  <span>Check indicator and drawing alerts in the background</span>
  <input type="checkbox" checked={chartAlerts.background} onchange={(e) => { chartAlerts.background = e.currentTarget.checked; invoke("set_background_chart_alerts", { enabled: chartAlerts.background }).catch(console.warn); }} />
</label>
<p class="hint">Downloads candles for each symbol and interval with an armed alert about once per bar (at most every 15 minutes) while tickr runs, and keeps the window loaded in memory when it is minimized or closed to the tray.</p>
{/if}
