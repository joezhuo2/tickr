<script lang="ts">
  import { num, amount, signed } from "../lib/format";
  import { moreMetrics } from "../lib/backtest/metrics";
  import type { Report } from "../lib/backtest/backtest";

  let { report, currency }: { report: Report; currency: string } = $props();
  const m = $derived(moreMetrics(report));

  const tone = (v: number | null) => (v == null ? "" : v > 0 ? "up" : v < 0 ? "down" : "");
  const pct = (v: number | null) => (v == null ? "—" : `${signed(v)}%`);
  const ratio = (v: number | null) => (v == null ? "—" : Number.isFinite(v) ? num(v, 2) : "∞");
  function held(s: number | null): string {
    if (s == null) return "—";
    if (s >= 86_400) return `${num(s / 86_400, 1)} d`;
    if (s >= 3600) return `${num(s / 3600, 1)} h`;
    return `${num(s / 60, 0)} min`;
  }
</script>

<section aria-label="More metrics">
  <h3>More metrics</h3>
  <div class="more">
    <div><span title="Like Sharpe, but divides by the deviation of losing bars only">Sortino</span><strong>{ratio(m.sortino)}</strong></div>
    <div><span title="Average result per trade">Expectancy</span><strong class={tone(m.expectancy)}>{m.expectancy_cash != null ? `${amount(m.expectancy_cash, currency)} · ` : ""}{pct(m.expectancy)}</strong></div>
    <div><span>Average win</span><strong class={tone(m.avg_win)}>{pct(m.avg_win)}</strong></div>
    <div><span>Average loss</span><strong class={tone(m.avg_loss)}>{pct(m.avg_loss)}</strong></div>
    <div><span title="Average win over average loss">Payoff ratio</span><strong>{ratio(m.payoff)}</strong></div>
    <div><span>Largest win</span><strong class={tone(m.largest_win)}>{pct(m.largest_win)}</strong></div>
    <div><span>Largest loss</span><strong class={tone(m.largest_loss)}>{pct(m.largest_loss)}</strong></div>
    <div><span>Win streak</span><strong>{num(m.win_streak, 0)}</strong></div>
    <div><span>Losing streak</span><strong>{num(m.loss_streak, 0)}</strong></div>
    <div><span>Average hold</span><strong>{m.avg_bars != null ? `${num(m.avg_bars, 1)} bars · ${held(m.avg_seconds)}` : "—"}</strong></div>
    <div><span title="Share of bars with an open position">Exposure</span><strong>{m.exposure != null ? `${num(m.exposure, 1)}%` : "—"}</strong></div>
    <div><span title="Compound annual growth rate; needs at least 90 days of curve">CAGR</span><strong class={tone(m.cagr)}>{pct(m.cagr)}</strong></div>
    <div><span title="CAGR over max drawdown">Calmar</span><strong>{ratio(m.calmar)}</strong></div>
    <div><span title="Total return over max drawdown">Recovery factor</span><strong>{ratio(m.recovery)}</strong></div>
  </div>
</section>

<style>
  h3 {
    margin: 10px 0 4px;
    font-size: 12px;
    font-weight: 600;
  }
  .more {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(118px, 1fr));
    gap: 4px 14px;
    margin: 6px 0 2px;
  }
  .more div {
    display: flex;
    flex-direction: column;
  }
  span {
    color: var(--muted);
  }
  strong {
    font-weight: 600;
  }
  .up {
    color: var(--up);
  }
  .down {
    color: var(--down);
  }
</style>
