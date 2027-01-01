import { studySettings as ss } from "../../studies/studyStore.svelte";
import { valueArea, volumeProfile } from "../../studies/indicators";
import type { Geo, Scene } from "./scene";

type Profile = NonNullable<ReturnType<typeof volumeProfile>>;
type Area = NonNullable<ReturnType<typeof valueArea>>;

export function profileAlpha(k: number, vol: number, peak: number, va: Area | null) {
  if (!va) return vol === peak ? 0.45 : 0.2;
  return k < va.lo || k > va.hi ? 0.12 : k === va.poc ? 0.55 : 0.35;
}

export function profileLevels(ctx: CanvasRenderingContext2D, g: Geo, profile: Profile, va: Area, xa: number, xb: number, v: (name: string) => string) {
  const at = (k: number) => g.y(profile.lo + k * profile.step);
  ctx.save();
  ctx.strokeStyle = v("--muted");
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(xa, at(va.poc + 0.5));
  ctx.lineTo(xb, at(va.poc + 0.5));
  ctx.stroke();
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  for (const k of [va.lo, va.hi + 1]) {
    ctx.moveTo(xa, at(k));
    ctx.lineTo(xb, at(k));
  }
  ctx.stroke();
  ctx.restore();
}

export function drawProfile(scene: Scene, ctx: CanvasRenderingContext2D, g: Geo, i0: number, i1: number, v: (name: string) => string, bins = 24) {
  const { candles } = scene;
  const profile = volumeProfile(candles, i0, i1, bins);
  if (!profile) return;
  const peak = Math.max(...profile.volumes);
  const va = ss.showPoc ? valueArea(profile.volumes, ss.vpArea) : null;
  const x0 = g.x(i0) - g.step / 2;
  const x1 = g.x(i1) + g.step / 2;
  const maxW = (x1 - x0) * 0.6;
  ctx.save();
  ctx.fillStyle = v("--muted");
  profile.volumes.forEach((vol, k) => {
    const top = g.y(profile.lo + (k + 1) * profile.step);
    const bottom = g.y(profile.lo + k * profile.step);
    ctx.globalAlpha = profileAlpha(k, vol, peak, va);
    ctx.fillRect(x0, top, peak > 0 ? (vol / peak) * maxW : 0, Math.max(1, bottom - top - 1));
  });
  ctx.restore();
  if (va) profileLevels(ctx, g, profile, va, x0, x1, v);
}
