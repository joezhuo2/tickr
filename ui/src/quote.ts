import { mount } from "svelte";
import "./theme.css";
import QuickQuote from "./QuickQuote.svelte";
import type { Palette, Theme } from "./lib/types";

declare global {
  interface Window {
    __TICKR_QUOTE__?: { theme: Theme; palette: Palette; symbol: string } | null;
  }
}

mount(QuickQuote, { target: document.getElementById("quote")! });
