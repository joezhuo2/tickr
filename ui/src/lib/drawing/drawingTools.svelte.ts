import type { Drawing, DrawingIcon, DrawingPoint } from "../types";
import { type History, PEN_MAX_POINTS, POINT_COUNT, type Pixel, clickSelects, copyDrawing, dropRepeats, indexToTime, nextDrawingId, pathBounds, positionPoints, pressAction, rebaseHistory, simplifyPath, snapPrice, undoReducer, visibleOn } from "./drawing";
import type { Tool } from "./drawTools";
import { barsPatternPoints } from "./drawShapes";
import { drawingFlag } from "./drawGroupStore.svelte";
import { drawingStyles } from "./drawingStyleStore.svelte";
import { marqueeIds, moveGroup, rectBetween, removeIds, replaceDrawings, toggleId } from "./drawSelect";
import { noteBar, snapNoteTime } from "../chart/notes";
import { pan } from "../chart/viewport";
import { placeable, shiftRange, stretchRange } from "../chart/scale";
import { prefs } from "../ui/prefsStore.svelte";
import { rr } from "./rrStore.svelte";
import { hitDrawing, inPlot, multi, onAxis, screen, stroked } from "./drawingHit";
import type { Scene } from "../chart/paint/scene";

export function createDrawingTools(scene: Scene) {
  let orderDrag = $state<{ id: string; price: number } | null>(null);
  let dragX = $state<number | null>(null);
  let dragY = 0;
  let axisY: number | null = null;
  let iconGlyph = $state<DrawingIcon>("check");
  let placed = 0;
  let tool = $state<Tool>("cursor");
  let selected = $state<number | null>(null);
  let hideDrawings = $state(readFlag("tickr.hideDrawings"));
  let stayInTool = $state(readFlag("tickr.stayInTool"));
  let group = $state<number[]>([]);
  let marquee = $state<{ start: Pixel; end: Pixel } | null>(null);
  let pressed: { id: number; start: Pixel } | null = null;
  let groupMoved = $state<Drawing[] | null>(null);
  let erasing = $state<number[] | null>(null);
  let magnet = $state(readMagnet());

  function readFlag(key: string) {
    try { return localStorage.getItem(key) === "1"; } catch { return false; }
  }

  function readMagnet() {
    return readFlag("tickr.magnet");
  }

  function toggleHideDrawings() {
    hideDrawings = !hideDrawings;
    selected = null;
    try { localStorage.setItem("tickr.hideDrawings", hideDrawings ? "1" : "0"); } catch { /* storage unavailable */ }
  }

  function toggleStayInTool() {
    stayInTool = !stayInTool;
    try { localStorage.setItem("tickr.stayInTool", stayInTool ? "1" : "0"); } catch { /* storage unavailable */ }
  }

  function toggleMagnet() {
    magnet = !magnet;
    try { localStorage.setItem("tickr.magnet", magnet ? "1" : "0"); } catch { /* storage unavailable */ }
  }
  let history = $state<History>({ past: [], present: [], future: [] });
  let preview = $state<Drawing | null>(null);
  let editing = $state<{ point: DrawingPoint; x: number; y: number; points?: DrawingPoint[]; id?: number } | null>(null);
  let inputText = $state("");
  let noteEdit = $state<{ id: number | null; point: DrawingPoint; text: string; color: string; x: number; y: number } | null>(null);
  let notePicking = $state(false);

  function openNote(d: Drawing, x: number, y: number) {
    cancelDrawing();
    noteEdit = { id: d.id, point: d.points[0], text: d.text, color: d.color ?? "", x, y };
  }

  function saveNote() {
    const e = noteEdit;
    if (!e || scene.drawingBusy) return;
    const text = e.text.trim();
    const now = Date.now();
    if (!text) noteEdit = null;
    else if (e.id == null) addDrawing({ id: 0, kind: "note", points: [e.point], text, color: e.color, created: now, edited: now });
    else { void changeDrawings(list.map((d) => (d.id === e.id ? { ...d, text, color: e.color, edited: now } : d))); noteEdit = null; }
  }

  function deleteNote() {
    const e = noteEdit;
    if (!e || scene.drawingBusy) return;
    if (e.id != null) void changeDrawings(list.filter((d) => d.id !== e.id));
    noteEdit = null;
  }
  let gesture: { start: Pixel; original: Drawing | null; endpoint: number; moved: boolean; second: boolean } | null = null;
  const drawingSymbol = $derived(scene.chart?.meta.symbol.toUpperCase() ?? "");
  const list = $derived(scene.drawings[drawingSymbol] ?? []);
  const selectedDrawing = $derived(selected == null ? null : (list.find((d) => d.id === selected) ?? null));
  const groupIds = $derived(selected != null && group.includes(selected) ? group.filter((id) => list.some((d) => d.id === id)) : []);
  const isSelected = (id: number) => id === selected || groupIds.includes(id);
  const noteMarks = $derived(hideDrawings ? [] : list.flatMap((d) => {
    const i = d.kind === "note" && !drawingFlag(drawingSymbol, d, "hidden") ? noteBar(scene.axisTimes, d.points[0].t) : null;
    if (i == null) return [];
    const at = { x: scene.geo.x(i), y: scene.geo.y(d.points[0].price) };
    return inPlot(scene, at) ? [{ d, ...at }] : [];
  }));

  function cancelDrawing() {
    tool = "cursor";
    preview = null;
    placed = 0;
    editing = null;
    noteEdit = null;
    notePicking = false;
    gesture = null;
    pressed = null;
    dragX = null;
    axisY = null;
    orderDrag = null;
    marquee = null;
    groupMoved = null;
    erasing = null;
  }

  function chooseTool(next: Tool) {
    cancelDrawing();
    tool = next;
    selected = null;
    scene.hover = null;
    scene.wrap?.focus();
  }

  async function changeDrawings(action: Drawing[] | "undo" | "redo") {
    if (scene.drawingBusy) return;
    const symbol = drawingSymbol;
    const next = undoReducer(rebaseHistory(history, list), action);
    if (next.present === list) return;
    if (await scene.saveDrawings(symbol, next.present) && drawingSymbol === symbol) history = next;
  }

  function restyle(patch: Partial<Drawing>) {
    if (selected == null) return;
    void changeDrawings(list.map((d) => (isSelected(d.id) ? { ...d, ...patch } : d)));
  }

  const isLocked = (d: Drawing) => drawingFlag(drawingSymbol, d, "locked");

  function removeDrawing() {
    if (selected == null || scene.drawingBusy || (selectedDrawing && drawingFlag(drawingSymbol, selectedDrawing, "locked") && !groupIds.length)) return;
    void changeDrawings(removeIds(list, groupIds.length ? groupIds : [selected], isLocked));
    selected = null;
  }

  function addDrawing(d: Drawing) {
    const id = nextDrawingId(list);
    const s = drawingStyles.defaults[d.kind];
    void changeDrawings([...list, { ...d, ...(s && { color: d.color || s.color, width: s.width, dashed: s.dashed }), id }]);
    const keep = stayInTool ? tool : "cursor";
    cancelDrawing();
    tool = keep;
  }

  function pasteDrawing(d: Drawing) {
    if (scene.drawingBusy) return;
    const shift = scene.geo.hi > scene.geo.lo && scene.geo.hi > 0 ? Math.min(0.2, ((scene.geo.hi - scene.geo.lo) * 0.03) / scene.geo.hi) : 0.01;
    const log = scene.geo.scale === "log";
    const copy = copyDrawing(d, list, scene.axisTimes, 3, log ? shift : 0, log ? 0 : (scene.geo.hi - scene.geo.lo) * 0.03);
    cancelDrawing();
    void changeDrawings([...list, copy]);
    selected = copy.id;
  }

  function finishShape(d: Drawing) {
    if (d.kind === "barspattern") {
      const points = barsPatternPoints(scene.candles, scene.axisTimes, d.points[0].t, d.points[1].t);
      if (points.length >= 4) addDrawing({ ...d, points }); else cancelDrawing();
      return;
    }
    if (d.kind === "position") { addDrawing({ ...d, points: positionPoints(d.points, rr.reward) }); return; }
    if (d.kind !== "callout") { addDrawing(d); return; }
    const at = screen(scene, d.points[1]);
    preview = null;
    placed = 0;
    tool = "cursor";
    editing = { point: d.points[0], points: d.points, x: Math.min(at.x, Math.max(scene.PAD.l, scene.width - 220)), y: at.y - 10 };
    inputText = "";
  }

  function editText(d: Drawing) {
    const at = screen(scene, d.points[d.kind === "callout" ? 1 : 0]);
    cancelDrawing();
    editing = { point: d.points[0], id: d.id, x: Math.min(at.x, Math.max(scene.PAD.l, scene.width - 220)), y: at.y - (d.kind === "callout" ? 10 : 16) };
    inputText = d.text;
  }

  function commitText(text: string) {
    const e = editing;
    if (!e) return;
    if (e.id == null) { addDrawing({ id: 0, kind: e.points ? "callout" : "text", points: e.points ?? [e.point], text }); return; }
    void changeDrawings(list.map((d) => (d.id === e.id ? { ...d, text } : d)));
    cancelDrawing();
  }

  function selectDrawing(id: number, all: number[] = []) {
    const d = list.find((x) => x.id === id);
    if (!d) return;
    cancelDrawing();
    scene.showNote(id);
    group = all;
    if (d.kind !== "note") selected = id;
    else { const at = screen(scene, d.points[0]); openNote(d, at.x, at.y); }
  }

  function treeChange(next: Drawing[]) {
    if (!next.some((d) => d.id === selected)) selected = null;
    void changeDrawings(next);
  }

  function pixel(e: MouseEvent): Pixel {
    const r = scene.wrap!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  function anchor(p: Pixel, snap = magnet): DrawingPoint {
    const at = scene.view.start + (p.x - scene.PAD.l) / scene.geo.step - 0.5;
    const priceAt = scene.geo.price;
    const price = priceAt(p.y);
    return {
      t: Math.round(indexToTime(scene.axisTimes, at)),
      price: snap ? snapPrice(price, scene.candles[Math.round(at)], Math.abs(priceAt(p.y - 12) - price)) : price,
    };
  }

  function onDown(e: PointerEvent) {
    scene.priceMenu = null;
    if (e.button !== 0 || scene.geo.n === 0 || (e.target as Element).closest(".exports, .drawing-tools, .note-marker, .note-pop, .pane-tools, .compare-box, input")) return;
    scene.wrap!.focus();
    const p = pixel(e);
    if (!inPlot(scene, p)) {
      if (onAxis(scene, p)) axisY = e.clientY;
      else if (tool === "cursor") { dragX = e.clientX; dragY = e.clientY; }
      else return;
      scene.wrap!.setPointerCapture(e.pointerId);
      return;
    }
    if (scene.drawingBusy) return;
    if (tool === "cursor") {
      scene.wrap!.setPointerCapture(e.pointerId);
      scene.hover = null;
      const line = scene.onmoveorder ? scene.orderLines.find((l) => Math.abs(scene.geo.y(l.price) - p.y) <= 5) : undefined;
      if (line) { orderDrag = { id: line.id, price: line.price }; selected = null; return; }
      const hit = hitDrawing(scene, p);
      if (e.shiftKey) {
        if (hit) {
          group = toggleId(groupIds.length ? groupIds : selected != null ? [selected] : [], hit.drawing.id);
          selected = group.includes(hit.drawing.id) ? hit.drawing.id : (group.at(-1) ?? null);
        } else marquee = { start: p, end: p };
        return;
      }
      const action = pressAction(hit && { id: hit.drawing.id, endpoint: hit.endpoint }, selected, groupIds);
      if (!hit || !groupIds.includes(hit.drawing.id)) group = [];
      if (action === "pan" || !hit) {
        selected = null;
        pressed = hit && { id: hit.drawing.id, start: p };
        dragX = e.clientX; dragY = e.clientY;
      } else if (!hit.drawing.locked) gesture = { start: p, original: hit.drawing, endpoint: hit.endpoint, moved: false, second: false };
      return;
    }
    if (tool === "eraser") {
      scene.wrap!.setPointerCapture(e.pointerId);
      scene.hover = null;
      const hit = hitDrawing(scene, p);
      erasing = hit ? [hit.drawing.id] : [];
      return;
    }
    const point = anchor(p);
    if (!placeable(point.price, scene.geo.scale)) return;
    scene.wrap!.setPointerCapture(e.pointerId);
    scene.hover = null;
    if (tool === "pen" || tool === "brush") {
      preview = { id: 0, kind: tool, points: [point], text: "" };
      gesture = { start: p, original: null, endpoint: -1, moved: false, second: false };
      return;
    }
    if (tool === "hline" || tool === "avwap" || tool === "vline" || tool === "hray" || tool === "arrowup" || tool === "arrowdown" || tool === "pricelabel") { addDrawing({ id: 0, kind: tool, points: [point], text: "" }); return; }
    if (tool === "icon") { addDrawing({ id: 0, kind: "icon", points: [point], text: "", icon: iconGlyph }); return; }
    if (tool === "polyline") {
      preview = preview ? { ...preview, points: [...preview.points.slice(0, -1), point, point] } : { id: 0, kind: "polyline", points: [point, point], text: "" };
      placed = preview.points.length - 1;
      if (preview.points.length > PEN_MAX_POINTS) finishPolyline();
      return;
    }
    if (tool === "note") {
      tool = "cursor";
      noteEdit = { id: null, point: { ...point, t: snapNoteTime(scene.axisTimes, point.t) }, text: "", color: "", x: p.x, y: p.y };
      return;
    }
    if (tool === "text") {
      editing = { point, x: Math.min(p.x, Math.max(scene.PAD.l, scene.width - 220)), y: p.y };
      inputText = "";
      return;
    }
    if (tool === "ruler" || multi(tool)) {
      const kind = tool === "ruler" ? "trend" : (tool as Drawing["kind"]);
      const need = POINT_COUNT[kind] ?? 2;
      if (!preview) {
        preview = { id: 0, kind, points: Array.from({ length: need }, () => point), text: "" };
        placed = 1;
      } else {
        placed = Math.min(placed + 1, need);
        preview = { ...preview, points: preview.points.map((q, i) => (i < placed - 1 ? q : point)) };
      }
      gesture = { start: p, original: null, endpoint: -1, moved: false, second: placed >= need };
      return;
    }
  }

  function extendStroke(p: Pixel) {
    if (!preview || !gesture) return;
    gesture.moved ||= Math.hypot(p.x - gesture.start.x, p.y - gesture.start.y) > 3;
    const c = { x: Math.max(scene.PAD.l, Math.min(scene.width - scene.PAD.r, p.x)), y: Math.max(scene.PAD.t, Math.min(scene.PAD.t + scene.geo.mainH, p.y)) };
    const from = screen(scene, preview.points[preview.points.length - 1]);
    if (Math.hypot(c.x - from.x, c.y - from.y) < 1 || preview.points.length >= 2000) return;
    const point = anchor(c);
    if (!placeable(point.price, scene.geo.scale)) return;
    preview = { ...preview, points: [...preview.points, point] };
  }

  function finishStroke() {
    const stroke = preview;
    const moved = gesture?.moved;
    preview = null;
    gesture = null;
    if (!stroke || !moved) return;
    const points = simplifyPath(stroke.points, (p) => screen(scene, p));
    if (points.length < 2) return;
    addDrawing({ ...stroke, points });
    tool = stroke.kind;
  }

  function finishPolyline() {
    if (!preview || preview.kind !== "polyline") return;
    const points = dropRepeats(preview.points.slice(0, -1), (p) => screen(scene, p));
    if (points.length >= 2) addDrawing({ ...preview, points });
    else cancelDrawing();
  }

  function moveDrawing(e: MouseEvent): boolean {
    if (!gesture && !preview) return false;
    const p = pixel(e);
    if (stroked(tool) && preview && !gesture?.original) {
      extendStroke(p);
      scene.hover = null;
      return true;
    }
    const point = anchor(p);
    if (!placeable(point.price, scene.geo.scale)) return true;
    if (gesture) gesture.moved ||= Math.hypot(p.x - gesture.start.x, p.y - gesture.start.y) > 3;
    if (gesture?.original) {
      if (!gesture.moved) return true;
      const { original, endpoint, start } = gesture;
      if (endpoint < 0 && groupIds.length > 1 && groupIds.includes(original.id)) {
        const shift = (a: DrawingPoint) => { const old = screen(scene, a); return anchor({ x: old.x + p.x - start.x, y: old.y + p.y - start.y }, false); };
        groupMoved = moveGroup(list, groupIds, shift, isLocked, (price) => placeable(price, scene.geo.scale)) ?? groupMoved;
        scene.hover = null;
        return true;
      }
      const base = original.kind === "position" ? positionPoints(original.points, rr.reward) : original.points;
      const points = base.map((a, i) => {
        if (endpoint >= 0) return i === endpoint ? point : a;
        const old = screen(scene, a);
        return anchor({ x: old.x + p.x - start.x, y: old.y + p.y - start.y }, false);
      });
      if (original.kind === "position" && endpoint >= 0) {
        const t = points[endpoint === 2 ? 2 : 1].t;
        points[1] = { ...points[1], t };
        points[2] = { ...points[2], t };
        if (endpoint === 0) points[3] = { t: point.t, price: base[3].price + point.price - base[0].price };
      }
      if ([...base, ...points].every((a) => placeable(a.price, scene.geo.scale))) preview = { ...original, points };
    } else if (preview) preview = { ...preview, points: preview.points.map((q, i) => (i < placed ? q : point)) };
    scene.hover = null;
    return true;
  }

  function onUp(e: PointerEvent) {
    if (orderDrag) {
      const line = scene.orderLines.find((l) => l.id === orderDrag!.id);
      if (line && Math.abs(scene.geo.y(line.price) - scene.geo.y(orderDrag.price)) > 1) scene.onmoveorder?.(orderDrag.id, orderDrag.price);
      orderDrag = null;
    }
    if (erasing) {
      if (erasing.length) void changeDrawings(removeIds(list, erasing));
      erasing = null;
    }
    if (marquee) {
      const items = hideDrawings ? [] : list.filter((d) => d.kind !== "note" && !drawingFlag(drawingSymbol, d, "hidden") && visibleOn(d, scene.intervalCls)).map((d) => ({ id: d.id, box: pathBounds(d.points.map((p) => screen(scene, p))) }));
      group = marqueeIds(items, rectBetween(marquee.start, marquee.end));
      selected = group.at(-1) ?? null;
      marquee = null;
    }
    if (gesture) {
      moveDrawing(e);
      if (groupMoved) {
        if (gesture.moved) void changeDrawings(replaceDrawings(list, groupMoved));
        groupMoved = null;
      } else if (gesture.original) {
        if (gesture.moved && preview) void changeDrawings(list.map((d) => d.id === preview!.id ? preview! : d));
        preview = null;
      } else if (stroked(tool)) finishStroke();
      else if (tool === "ruler") cancelDrawing();
      else if (preview && (gesture.second || (gesture.moved && preview.points.length === 2))) finishShape(preview);
      else if (preview && gesture.moved) placed = Math.max(placed, 2);
      gesture = null;
    }
    const click = clickSelects(pressed, pixel(e));
    if (click != null) selected = click;
    pressed = null;
    dragX = null;
    axisY = null;
    if (scene.wrap?.hasPointerCapture(e.pointerId)) scene.wrap.releasePointerCapture(e.pointerId);
  }

  function textKey(e: KeyboardEvent) {
    if (e.key !== "Enter" && e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === "Enter" && editing && inputText.trim() && Array.from(inputText).length <= 200) commitText(inputText);
    else if (e.key === "Escape") cancelDrawing();
    if (!editing) scene.wrap?.focus();
  }

  function onMove(e: MouseEvent) {
    const at = pixel(e);
    scene.plusY = tool === "cursor" && axisY == null && !scene.priceMenu && onAxis(scene, at) ? at.y : null;
    if (axisY != null) {
      scene.manual = stretchRange(scene.geo.lo, scene.geo.hi, scene.geo.scale, Math.exp((e.clientY - axisY) * 0.006));
      axisY = e.clientY;
      scene.hover = null;
      return;
    }
    if (orderDrag) {
      const to = anchor(pixel(e), false).price;
      if (Number.isFinite(to) && to > 0) orderDrag = { ...orderDrag, price: to };
      scene.hover = null;
      return;
    }
    if (erasing) {
      const hit = hitDrawing(scene, pixel(e), erasing);
      if (hit) erasing = [...erasing, hit.drawing.id];
      scene.hover = null;
      return;
    }
    if (marquee) {
      marquee = { ...marquee, end: pixel(e) };
      scene.hover = null;
      return;
    }
    if (moveDrawing(e)) return;
    if (tool !== "cursor" || (e.target instanceof Element && e.target.closest(".drawing-tools, .pane-tools, input"))) { scene.hover = null; return; }
    if (dragX != null) {
      if (clickSelects(pressed, at) == null) pressed = null;
      if (scene.view.start + (dragX - e.clientX) / scene.geo.step < 0) scene.onolder?.();
      scene.view = pan(scene.view, scene.geo.n, (dragX - e.clientX) / scene.geo.step);
      if (scene.manual) scene.manual = shiftRange(scene.geo.lo, scene.geo.hi, scene.geo.scale, (prefs.invert_scale ? dragY - e.clientY : e.clientY - dragY) / scene.geo.priceH);
      dragX = e.clientX;
      dragY = e.clientY;
      scene.hover = null;
      scene.emitWindow();
      return;
    }
    const r = scene.wrap!.getBoundingClientRect();
    const x = e.clientX - r.left;
    const ly = e.clientY - r.top;
    if (!(e.target as Element).closest(".legend-tools")) {
      const near = (room: number) => scene.ink.legendHits.find((h) => x >= h.x - 2 && x <= h.x + h.w + room && ly >= h.y - 3 && ly <= h.y + 13);
      scene.legendHover = near(2) ?? near(76) ?? null;
    }
    if (scene.geo.n === 0 || x < scene.PAD.l || x > scene.width - scene.PAD.r) {
      scene.hover = null;
      return;
    }
    scene.hover = Math.max(scene.geo.i0, Math.min(scene.geo.j1, Math.floor(scene.view.start + (x - scene.PAD.l) / scene.geo.step)));
  }

  return {
    get hideDrawings() { return hideDrawings; },
    get list() { return list; },
    get drawingSymbol() { return drawingSymbol; },
    get orderDrag() { return orderDrag; },
    get preview() { return preview; },
    get selected() { return selected; },
    set selected(v) { selected = v; },
    get tool() { return tool; },
    get groupIds() { return groupIds; },
    get marquee() { return marquee; },
    get groupMoved() { return groupMoved; },
    get erasing() { return erasing; },
    get history() { return history; },
    set history(v) { history = v; },
    get gesture() { return gesture; },
    get selectedDrawing() { return selectedDrawing; },
    get stayInTool() { return stayInTool; },
    get magnet() { return magnet; },
    get dragX() { return dragX; },
    get iconGlyph() { return iconGlyph; },
    set iconGlyph(v) { iconGlyph = v; },
    get noteMarks() { return noteMarks; },
    get noteEdit() { return noteEdit; },
    set noteEdit(v) { noteEdit = v; },
    get notePicking() { return notePicking; },
    set notePicking(v) { notePicking = v; },
    get editing() { return editing; },
    get inputText() { return inputText; },
    set inputText(v) { inputText = v; },
    cancelDrawing,
    onMove,
    anchor,
    addDrawing,
    chooseTool,
    toggleMagnet,
    toggleStayInTool,
    toggleHideDrawings,
    isSelected,
    changeDrawings,
    pasteDrawing,
    removeDrawing,
    finishPolyline,
    onDown,
    onUp,
    pixel,
    editText,
    restyle,
    selectDrawing,
    treeChange,
    openNote,
    saveNote,
    deleteNote,
    textKey,
  };
}
