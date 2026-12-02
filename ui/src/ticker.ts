import { mount } from "svelte";
import "./theme.css";
import Ticker from "./Ticker.svelte";

mount(Ticker, { target: document.getElementById("ticker")! });
