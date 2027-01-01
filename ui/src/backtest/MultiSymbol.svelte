<script lang="ts">
  import { MAX_SYMBOLS, parseSymbols, symbolRows, tradesCsv } from "../lib/backtest/backtest";
  import { METRICS, tone, type Metric } from "../lib/backtest/metrics";
  import { multiSheets, type ReportInfo, type SymbolRun } from "../lib/backtest/report";
  import { intrabarLine } from "../lib/chart/intrabar";
  import { xlsx } from "../lib/xlsx";

  let {
    symbols: symbolText = $bindable(),
    watchlist,
    busy,
    start,
    info: reportInfo,
    download,
    stampDay,
    show,
    onerror,
  }: {
    symbols: string;
    watchlist: readonly string[];
    busy: boolean;
    start: (ready: boolean) => ((symbol: string, seen: (tf: string) => void) => Promise<SymbolRun>) | null;
    info: (line: string | null) => Promise<ReportInfo>;
    download: (data: BlobPart, name: string, type?: string) => void;
    stampDay: () => string;
    show: (key: Metric, v: number | null | undefined) => string;
    onerror: (message: string) => void;
  } = $props();

  let multi = $state.raw<SymbolRun[] | null>(null);
  let multiBusy = $state(false);
  let multiLine: string | null = null;
  let multiDone = $state(0);
  const multiSymbols = $derived(parseSymbols(symbolText));
  const multiTable = $derived(multi ? symbolRows(multi) : null);

  async function runMulti() {
    const runOne = start(multiSymbols.length > 0);
    if (!runOne) return;
    multiBusy = true;
    multiDone = 0;
    const out: SymbolRun[] = [];
    let tfSeen: string | null = null;
    for (const sym of multiSymbols) {
      try {
        out.push(await runOne(sym, (tf) => (tfSeen ??= tf)));
      } catch (e) {
        out.push({ symbol: sym, report: null, error: e instanceof Error ? e.message : String(e) });
      }
      multiDone = out.length;
      multi = out.slice();
    }
    const covers = out.flatMap((r) => (r.report?.intrabar ? [r.report.intrabar] : []));
    multiLine = intrabarLine(covers.length ? { covered: covers.reduce((n, c) => n + c.covered, 0), total: covers.reduce((n, c) => n + c.total, 0) } : undefined, tfSeen);
    multiBusy = false;
  }

  function exportMulti() {
    const runs = (multi ?? []).flatMap((r) => (r.report ? [{ symbol: r.symbol, report: r.report }] : []));
    if (runs.length) download(tradesCsv(runs), `tickr-backtest-symbols-${stampDay()}.csv`);
  }

  async function exportMultiXlsx() {
    if (!multi || !multiTable) return;
    try {
      const info = await reportInfo(multiLine);
      download(xlsx(multiSheets(multi, multiTable, info)), `tickr-backtest-symbols-${stampDay()}.xlsx`, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    } catch (e) {
      onerror(e instanceof Error ? e.message : String(e));
    }
  }
</script>

<section aria-label="Multi-symbol backtest">
  <h3>Run on several symbols</h3>
  <div class="sweep">
    <label class="expr">Symbols <input bind:value={symbolText} spellcheck="false" autocapitalize="characters" placeholder="AAPL, MSFT, NVDA" /></label>
    {#if watchlist.length}<button type="button" class="btn" onclick={() => (symbolText = watchlist.slice(0, MAX_SYMBOLS).join(", "))}>Use watchlist</button>{/if}
    <button type="button" class="btn primary" disabled={multiBusy || busy || !multiSymbols.length} onclick={runMulti}>{multiBusy ? `Running ${multiDone + 1} of ${multiSymbols.length}…` : `Run on ${multiSymbols.length} symbol${multiSymbols.length === 1 ? "" : "s"}`}</button>
    {#if multi?.some((r) => r.report?.trades.length) && !multiBusy}<button type="button" class="btn" onclick={exportMulti}>Export trades CSV</button>{/if}
    {#if multi?.some((r) => r.report) && !multiBusy}<button type="button" class="btn" onclick={exportMultiXlsx}>Export XLSX</button>{/if}
  </div>
  <p class="note">Each symbol loads candles at the chart's interval for the same dates (or the chart's span with no dates) and runs the strategy above with its own capital. The total averages the symbols' returns as equal slices and pools their trades; its drawdown is the worst symbol's. Up to {MAX_SYMBOLS} symbols.</p>
  {#if multiTable}
    <table aria-label="Results per symbol">
      <thead><tr><th>Symbol</th>{#each METRICS as m (m.key)}<th>{m.label}</th>{/each}</tr></thead>
      <tbody>
        {#each multiTable.rows as row (row.symbol)}
          <tr>
            <td>{row.symbol}</td>
            {#if row.error}<td colspan={METRICS.length} class="muted">{row.error}</td>{:else}{#each METRICS as m (m.key)}<td class={m.key === "total_return" ? tone(row.total_return) : ""}>{show(m.key, row[m.key])}</td>{/each}{/if}
          </tr>
        {/each}
        <tr class="total">
          <td><strong>{multiTable.total.symbol}</strong></td>
          {#each METRICS as m (m.key)}<td class={m.key === "total_return" ? tone(multiTable.total.total_return) : ""}><strong>{show(m.key, multiTable.total[m.key])}</strong></td>{/each}
        </tr>
      </tbody>
    </table>
  {/if}
</section>

<style>
  .muted {
    color: var(--muted);
  }
  .sweep {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 10px;
  }
  .expr {
    flex: 1 1 260px;
  }
  .expr input {
    font: inherit;
    flex: 1;
    width: auto;
    font-family: ui-monospace, monospace;
  }
  input {
    width: 70px;
  }
  table {
    width: 100%;
  }
  th,
  td {
    white-space: nowrap;
  }
  th {
    border-bottom: 1px solid var(--faint);
  }
  .up {
    color: var(--up);
  }
  .down {
    color: var(--down);
  }
  .total td {
    border-top: 1px solid var(--faint);
  }
</style>
