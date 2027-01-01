import { invoke } from "@tauri-apps/api/core";
import type { Consensus, Earnings, Financials, Options, RatingChange, StatSection } from "../../lib/types";
import { store, stored } from "../../lib/ui/storage";
import type { Workspace } from "./workspace.svelte";

export function createInfo(app: Workspace) {
  // undefined while loading (skeleton), null when there is no logo.
  let logo = $state<string | null | undefined>(undefined);
  // undefined while loading, null when there is no coverage (or it failed).
  let analyst = $state.raw<Consensus | null | undefined>(undefined);
  let earnings = $state.raw<Earnings | null | undefined>(undefined);
  let ratingChanges = $state.raw<RatingChange[]>([]);
  let stats = $state.raw<StatSection[] | null | undefined>(undefined);
  let financials = $state.raw<Financials | null | undefined>(undefined);
  let financialsError = $state<string | null>(null);
  let financialsSym = "";
  let financialsSeq = 0;
  let options = $state.raw<Options | undefined>(undefined);
  let optionsError = $state<string | null>(null);
  let optionsLoading = $state(false);
  let optionsSeq = 0;
  let optionsSide = $state<"calls" | "puts" | "both">(((v) => (v === "puts" || v === "both" ? v : "calls"))(stored("tickr.optionsSide")));

  function storeOptionsSide() {
    store("tickr.optionsSide", optionsSide);
  }

  const latest: Record<string, number> = {};

  let missed = "";

  async function loadLogo() {
    const sym = app.nav.symbol;
    const l = await invoke<string | null>("get_logo", { symbol: sym }).catch(() => null);
    if (sym === app.nav.symbol) logo = l;
  }

  async function loadDetail<T>(command: string, manual: boolean, done: (result: T) => void, failed: (sym: string) => void, options = {}) {
    const mine = (latest[command] = (latest[command] ?? 0) + 1);
    const sym = app.nav.symbol;
    try {
      const result = await invoke<T>(command, { symbol: sym, ...options });
      if (mine === latest[command] && sym === app.nav.symbol) done(result);
    } catch (e) {
      if (!manual && mine === latest[command] && sym === app.nav.symbol) failed(sym);
      return String(e);
    }
  }

  const loadAnalyst = (manual = false) =>
    loadDetail<Consensus | null>("get_analyst", manual, (r) => (analyst = r), (sym) => { analyst = null; missed = sym; }, { force: manual });

  const loadEarnings = (manual = false) =>
    loadDetail<Earnings | null>("get_earnings", manual, (r) => (earnings = r), (sym) => { earnings = null; missed = sym; });

  const loadStats = (manual = false) =>
    loadDetail<StatSection[]>("get_stats", manual, (r) => (stats = r), (sym) => { stats = null; missed = sym; });

  const loadRatingChanges = (manual = false) =>
    loadDetail<RatingChange[]>("get_rating_changes", manual, (r) => (ratingChanges = r), () => (ratingChanges = []));

  async function loadFinancials(manual = false) {
    const mine = ++financialsSeq;
    const sym = app.nav.symbol;
    financialsError = null;
    try {
      const result = await invoke<Financials | null>("get_financials", { symbol: sym, force: manual });
      if (mine === financialsSeq && sym === app.nav.symbol) {
        financials = result;
        financialsSym = sym;
      }
    } catch (e) {
      if ((!manual || financials === undefined) && mine === financialsSeq && sym === app.nav.symbol) financialsError = String(e);
      return String(e);
    }
  }

  async function loadOptions(date?: number, manual = false) {
    const mine = ++optionsSeq;
    const sym = app.nav.symbol;
    optionsError = null;
    optionsLoading = true;
    try {
      const o = await invoke<Options>("get_options", { symbol: sym, date: date ?? null });
      if (mine === optionsSeq && sym === app.nav.symbol) options = o;
    } catch (e) {
      if ((!manual || !options) && mine === optionsSeq && sym === app.nav.symbol) optionsError = String(e);
      return String(e);
    } finally {
      if (mine === optionsSeq) optionsLoading = false;
    }
  }

  return {
    get logo() { return logo; },
    set logo(next) { logo = next; },
    get analyst() { return analyst; },
    set analyst(next) { analyst = next; },
    get earnings() { return earnings; },
    set earnings(next) { earnings = next; },
    get ratingChanges() { return ratingChanges; },
    set ratingChanges(next) { ratingChanges = next; },
    get stats() { return stats; },
    set stats(next) { stats = next; },
    get financials() { return financials; },
    set financials(next) { financials = next; },
    get financialsError() { return financialsError; },
    set financialsError(next) { financialsError = next; },
    get financialsSym() { return financialsSym; },
    set financialsSym(next) { financialsSym = next; },
    get missed() { return missed; },
    set missed(next) { missed = next; },
    loadLogo,
    loadAnalyst,
    loadEarnings,
    loadStats,
    loadFinancials,
    loadRatingChanges,
    get options() { return options; },
    set options(next) { options = next; },
    get optionsError() { return optionsError; },
    get optionsLoading() { return optionsLoading; },
    get optionsSide() { return optionsSide; },
    set optionsSide(next) { optionsSide = next; },
    loadOptions,
    storeOptionsSide,
  };
}
