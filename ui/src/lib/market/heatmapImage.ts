import { saveBlob } from "../ui/download";

const HEAD = 52;
const FOOT = 36;
const PAD = 12;

export function heatmapPng(map: HTMLElement, title: string, subtitle: string, legend: { color: string; label: string }[]): Promise<Blob> {
  const box = map.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const w = box.width + PAD * 2;
  const h = box.height + HEAD + FOOT;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext("2d")!;
  ctx.scale(dpr, dpr);
  const css = getComputedStyle(map);
  const v = (name: string) => css.getPropertyValue(name).trim();
  const font = css.fontFamily;
  const at = (r: DOMRect) => ({ x: r.left - box.left + PAD, y: r.top - box.top + HEAD });

  ctx.fillStyle = v("--bg");
  ctx.fillRect(0, 0, w, h);
  ctx.textBaseline = "middle";
  ctx.fillStyle = v("--text");
  ctx.font = `700 16px ${font}`;
  ctx.fillText(title, PAD, 20);
  ctx.fillStyle = v("--muted");
  ctx.font = `12px ${font}`;
  ctx.fillText(subtitle, PAD, 40);

  for (const el of map.querySelectorAll<HTMLElement>(".tile")) {
    const r = el.getBoundingClientRect();
    const p = at(r);
    ctx.fillStyle = getComputedStyle(el).backgroundColor;
    ctx.beginPath();
    ctx.roundRect(p.x + 0.5, p.y + 0.5, Math.max(0, r.width - 1), Math.max(0, r.height - 1), 4);
    ctx.fill();
  }
  for (const el of map.querySelectorAll<HTMLElement>(".blabel, .tsym, .tchg")) {
    const clip = (el.closest(".tile") ?? el.closest(".block") ?? el).getBoundingClientRect();
    const c = at(clip);
    const r = el.getBoundingClientRect();
    const p = at(r);
    const s = getComputedStyle(el);
    const text = el.textContent ?? "";
    ctx.save();
    ctx.beginPath();
    ctx.rect(c.x, c.y, clip.width, clip.height);
    ctx.clip();
    ctx.fillStyle = s.color;
    ctx.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
    ctx.textAlign = el.classList.contains("blabel") ? "left" : "center";
    const x = el.classList.contains("blabel") ? p.x + parseFloat(s.paddingLeft || "0") : p.x + r.width / 2;
    ctx.fillText(s.textTransform === "uppercase" ? text.toUpperCase() : text, x, p.y + r.height / 2);
    ctx.restore();
  }

  const probe = document.createElement("span");
  map.append(probe);
  let x = PAD;
  const y = h - FOOT / 2;
  ctx.font = `11px ${font}`;
  ctx.textAlign = "left";
  for (const l of legend) {
    probe.style.background = l.color;
    ctx.fillStyle = getComputedStyle(probe).backgroundColor;
    ctx.fillRect(x, y - 6, 28, 12);
    x += 32;
    if (l.label) {
      ctx.fillStyle = v("--muted");
      ctx.fillText(l.label, x, y);
      x += ctx.measureText(l.label).width + 8;
    }
  }
  probe.remove();
  ctx.textAlign = "right";
  ctx.fillStyle = v("--muted");
  ctx.fillText("tickr", w - PAD, y);
  return new Promise<Blob>((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error("toBlob failed"))), "image/png"));
}

export async function saveHeatmapImage(map: HTMLElement, title: string, subtitle: string, legend: { color: string; label: string }[]) {
  const name = `${title.replace(/[^\w.-]+/g, "_")}-${new Date().toISOString().slice(0, 10)}.png`;
  saveBlob(await heatmapPng(map, title, subtitle, legend), name);
}
