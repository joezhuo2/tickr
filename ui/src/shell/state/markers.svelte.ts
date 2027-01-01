import * as Backtest from "../../lib/backtest/backtest";
import { fundamentalPoints } from "../../lib/market/fundamentals";
import * as Practice from "../../lib/paper/practice";
import * as Replay from "../../lib/paper/replay";
import type { Workspace } from "./workspace.svelte";

export function createMarkers(app: Workspace) {
  const chartFundamentals = $derived(app.practice.exercise ? [] : Replay.known(fundamentalPoints(app.info.earnings), (p) => p.t, app.replay.cutoff));
  const chartEarnings = $derived(app.settings.dots.earnings && !app.practice.exercise ? (app.replay.state ? Replay.known(app.info.earnings?.history ?? [], (e) => e.reported, app.replay.cutoff) : app.info.earnings?.history) : []);
  const chartRatings = $derived(app.settings.dots.analysts && !app.practice.exercise ? (app.replay.state ? Replay.known(app.info.ratingChanges, (r) => r.date, app.replay.cutoff) : app.info.ratingChanges) : []);
  const chartNews = $derived(app.settings.dots.news && !app.practice.exercise ? (app.replay.state ? Replay.known(app.news.articles ?? [], (a) => a.published, app.replay.cutoff) : app.news.articles) : []);
  const chartFills = $derived(app.practice.exercise ? Practice.markers(app.practice.result, app.replay.bars) : app.backtest.marks && app.backtest.report && !app.replay.state ? Backtest.markers(app.backtest.report) : app.paper.fills);

  return {
    get fills() { return chartFills; },
    get fundamentals() { return chartFundamentals; },
    get earnings() { return chartEarnings; },
    get ratings() { return chartRatings; },
    get news() { return chartNews; },
  };
}
