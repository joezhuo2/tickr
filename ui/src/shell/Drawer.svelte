<script lang="ts">
  import { invoke } from "@tauri-apps/api/core";
  import StrategyDashboard from "../backtest/Dashboard.svelte";
  import ReplayBar from "../chart/ReplayBar.svelte";
  import { clockFor } from "../lib/options/strategy";
  import { brokerAvailable } from "../lib/paper/broker";
  import * as Replay from "../lib/paper/replay";
  import { expand } from "../lib/ui/motion";
  import PaperView from "../paper/Paper.svelte";
  import PracticeView from "../paper/Practice.svelte";
  import type { Workspace } from "./state/workspace.svelte";

  let { app }: { app: Workspace } = $props();
</script>

<div class="drawer">
{#if app.replay.state && app.replay.bars.length}
  <div class="below bar" transition:expand>
  <ReplayBar
    practice={!!app.practice.exercise}
    state={app.replay.state}
    intraday={app.replay.intraday}
    start={app.replay.input(app.replay.bars[app.replay.state.start].t)}
    min={app.replay.input(app.replay.bars[Replay.MIN_CONTEXT].t)}
    max={app.replay.input(app.replay.bars[app.replay.bars.length - 1].t)}
    when={app.replay.header?.when ?? ""}
    note={app.replay.note}
    onstart={app.replay.restart}
    ontoggle={() => app.replay.update(Replay.toggle)}
    onstep={() => app.replay.update(Replay.step)}
    onback={() => app.replay.update(Replay.stepBack)}
    onspeed={(speed) => app.replay.update((s) => Replay.setSpeed(s, speed))}
    onexit={app.replay.exit}
  />
  </div>
{/if}
{#if app.practice.exercise || app.practice.open}
  <div class="below bar" transition:expand>
  <PracticeView
    setup={app.practice.setup}
    groups={app.watch.groups}
    count={app.practice.count}
    exercise={app.practice.exercise}
    result={app.practice.result}
    summary={app.practice.summary}
    busy={app.practice.busy}
    error={app.practice.error}
    notice={app.practice.notice}
    imports={app.practice.imports}
    onimport={app.practice.importBars}
    currency={app.replay.base?.meta.currency ?? "USD"}
    canDecide={app.practice.canDecide}
    canClose={app.practice.canClose}
    whenAt={(i) => (app.replay.bars[i] ? app.replay.when(app.replay.bars[i].t) : "")}
    mode={app.practice.mode}
    onmode={(next) => (app.practice.mode = next)}
    quiz={app.practice.quiz}
    quizGuess={app.practice.quizGuess}
    quizScore={app.practice.quizScore}
    quizOutcome={app.practice.quizOutcome}
    onanswer={app.practice.answer}
    onsetup={(next) => (app.practice.setup = next)}
    onstart={app.practice.start}
    oncancel={app.practice.cancel}
    ondecide={app.practice.decide}
    onclose={app.practice.close}
    onend={app.practice.end}
    onnext={app.practice.start}
    onchange={app.practice.change}
    runs={app.practice.runs}
    saved={app.practice.runId != null}
    saving={app.practice.saving}
    onsave={app.practice.saveRun}
    onopen={app.practice.openRun}
    ondelete={app.practice.deleteRun}
    onannotate={app.practice.annotateRun}
  />
  </div>
{/if}
{#if app.panels.view === "paper"}
  <div class="below" transition:expand>
  {#if app.paper.account}
    <PaperView
      account={app.paper.account}
      symbol={app.nav.symbol}
      currency={app.chart.main?.meta.currency ?? app.quote.current?.currency ?? "USD"}
      replay={!!app.replay.state}
      mark={app.paper.mark}
      markLabel={app.replay.state ? "Last revealed close" : "Last quote"}
      marketBlock={app.paper.marketBlock}
      error={app.paper.error}
      notice={app.paper.notice}
      when={app.paper.when}
      onorder={app.paper.order}
      prefill={app.paper.prefill}
      snapshot={() => app.panels.chartView?.chartPng() ?? null}
      oncancel={app.paper.cancel}
      oncosts={app.paper.saveCosts}
      onreset={app.paper.reset}
      accounts={app.paper.accounts}
      fxRate={app.paper.rate ?? null}
      oncreate={(name, currency, startingCash, leverage) => app.paper.accountOp("create_paper_account", { name, currency, startingCash, leverage }, `Created paper account ${name}`)}
      onrename={(id, name) => app.paper.accountOp("rename_paper_account", { id, name }, "Paper account renamed")}
      onswitch={(id) => app.paper.accountOp("switch_paper_account", { id }, "Switched paper account")}
      ondelete={(id) => app.paper.accountOp("delete_paper_account", { id }, "Paper account deleted")}
      brokerAvailable={brokerAvailable(app.quote.dataProvider.has_keys, !!app.replay.state, !!app.practice.exercise)}
      brokerOn={app.paper.alpaca}
      onbroker={(on) => { app.paper.alpaca = on; invoke("set_paper_alpaca", { enabled: on }).catch(console.warn); }}
    />
  {:else}
    <div class="msg">{app.paper.error ?? "Loading the simulated account…"}</div>
  {/if}
  </div>
{:else if app.panels.view === "dashboard"}
  <div class="below" transition:expand>
  <StrategyDashboard loadBars={app.backtest.barsFor} ctx={app.backtest.pineContext} clock={app.chart.main ? clockFor(app.chart.main.meta) : undefined} currency={app.chart.main?.meta.currency ?? "USD"} when={app.chart.when} onbacktest={() => (app.backtest.open = true)} />
  </div>
{/if}
</div>

<style>
  .drawer {
    display: contents;
  }
  .below {
    flex: 0 1 auto;
    min-height: 0;
    max-height: 56%;
    display: flex;
    flex-direction: column;
  }
  .drawer .below > :global(*) {
    max-height: none;
  }
  .below.bar {
    flex: none;
    max-height: none;
  }
  .msg {
    flex: 1;
    display: grid;
    place-content: center;
    gap: 8px;
    color: var(--muted);
    text-align: center;
  }
</style>
