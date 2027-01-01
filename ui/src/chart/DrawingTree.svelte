<script lang="ts">
  import Icon from "../ui/Icon.svelte";
  import { DRAWING_NAMES, drawingSummary, visibleOn } from "../lib/drawing/drawing";
  import { addGroup, canMove, deleteGroup, descendantDrawings, effectiveFlag, groupFlag, groupItems, moveItem, treeRows, ungroup, type GroupTree, type TreeItem } from "../lib/drawing/drawGroups";
  import { groupTree, setGroupTree } from "../lib/drawing/drawGroupStore.svelte";
  import { reorder } from "../lib/ui/reorder";
  import type { Drawing, IntervalClass } from "../lib/types";

  let { symbol, list, selected, interval = null, busy, onselect, onchange, onclose }: {
    symbol: string;
    list: Drawing[];
    selected: number | null;
    interval?: IntervalClass | null;
    busy: boolean;
    onselect: (id: number, all?: number[]) => void;
    onchange: (next: Drawing[]) => void;
    onclose: () => void;
  } = $props();

  let renaming = $state<{ id: number; text: string; group?: boolean } | null>(null);
  let confirming = $state(false);
  let confirmGroup = $state<number | null>(null);
  let current = $state<number | null>(null);
  let picked = $state<TreeItem[]>([]);
  const tree = $derived(groupTree(symbol));
  const rows = $derived(treeRows(tree, list));
  const allHidden = $derived(list.length > 0 && list.every((d) => d.hidden));
  const allLocked = $derived(list.length > 0 && list.every((d) => d.locked));
  const removable = $derived(list.filter((d) => !effectiveFlag(tree, d, "locked")));
  const currentGroup = $derived(tree.groups.find((g) => g.id === current) ?? null);
  const targets = $derived(picked.length ? [null, ...treeRows({ ...tree, groups: tree.groups.map((g) => ({ ...g, collapsed: false })) }, []).flatMap((r) => (r.kind === "group" ? [r] : []))].filter((r) => picked.every((i) => canMove(tree, i, r?.g.id ?? null))) : []);

  const isPicked = (i: TreeItem) => picked.some((p) => p.kind === i.kind && p.id === i.id);
  const save = (next: GroupTree | null) => { if (next) setGroupTree(symbol, next); };

  function patch(id: number, p: Partial<Drawing>) {
    onchange(list.map((d) => (d.id === id ? { ...d, ...p } : d)));
  }

  function patchGroup(id: number, p: Partial<GroupTree["groups"][number]>) {
    save({ ...tree, groups: tree.groups.map((g) => (g.id === id ? { ...g, ...p } : g)) });
  }

  function rename() {
    const r = renaming;
    renaming = null;
    const text = r?.text.trim();
    if (!r || !text) return;
    if (r.group) patchGroup(r.id, { name: text.slice(0, 80) });
    else if (text !== list.find((d) => d.id === r.id)?.text) patch(r.id, { text });
  }

  function togglePick(i: TreeItem) {
    picked = isPicked(i) ? picked.filter((p) => p.kind !== i.kind || p.id !== i.id) : [...picked, i];
  }

  function newGroup() {
    const made = addGroup(tree, current);
    if (!made) return;
    save(made.tree);
    current = made.id;
    renaming = { id: made.id, text: "Group", group: true };
  }

  function groupPicked() {
    const made = groupItems(tree, picked);
    if (!made) return;
    save(made.tree);
    picked = [];
    current = made.id;
  }

  function ungroupCurrent() {
    if (current == null) return;
    save(ungroup(tree, current));
    current = null;
  }

  function moveTo(value: string) {
    const parent = value === "root" ? null : Number(value);
    let next: GroupTree | null = tree;
    for (const i of picked) next = next && moveItem(next, i, parent);
    if (next) { save(next); picked = []; }
  }

  function chooseGroup(id: number) {
    current = id;
    const ids = descendantDrawings(tree, id, list).filter((x) => list.some((d) => d.id === x && d.kind !== "note"));
    if (ids.length) onselect(ids[0], ids);
  }

  function removeGroup(id: number) {
    confirmGroup = null;
    const { tree: next, remove } = deleteGroup(tree, id, list);
    save(next);
    if (current === id || !next.groups.some((g) => g.id === current)) current = null;
    picked = [];
    if (remove.length) onchange(list.filter((d) => !remove.includes(d.id)));
  }

  function drop(from: number, to: number) {
    const a = rows[from];
    const b = to < 0 ? null : rows[to];
    if (!a) return;
    const item: TreeItem = a.kind === "group" ? { kind: "group", id: a.g.id } : { kind: "drawing", id: a.d.id };
    const parent = !b ? null : b.kind === "group" ? b.g.id : (tree.of[b.d.id] ?? null);
    save(moveItem(tree, item, tree.groups.some((g) => g.id === parent) ? parent : null));
  }

  function focusInput(input: HTMLInputElement) { input.focus(); input.select(); }

  function onKey(e: KeyboardEvent) {
    e.stopPropagation();
    if (e.key === "Escape" && !renaming && !confirming && confirmGroup == null) onclose();
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const names = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>("button.name")];
    const i = names.indexOf(document.activeElement as HTMLButtonElement);
    names[Math.max(0, Math.min(names.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)))]?.focus();
    e.preventDefault();
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div class="drawing-tools object-tree" role="dialog" aria-label="Drawings on this chart" tabindex="-1" onkeydown={onKey}>
  <div class="head">
    <strong>Drawings ({list.length})</strong>
    <button class="btn icon" title={allHidden ? "Show all" : "Hide all"} aria-label={allHidden ? "Show all" : "Hide all"} aria-pressed={allHidden} disabled={busy || !list.length} onclick={() => onchange(list.map((d) => ({ ...d, hidden: !allHidden })))}><Icon name={allHidden ? "eyeOff" : "eye"} /></button>
    <button class="btn icon" title={allLocked ? "Unlock all" : "Lock all"} aria-label={allLocked ? "Unlock all" : "Lock all"} aria-pressed={allLocked} disabled={busy || !list.length} onclick={() => onchange(list.map((d) => ({ ...d, locked: !allLocked })))}><Icon name="lock" /></button>
    <button class="btn icon danger" title="Delete every unlocked drawing" aria-label="Delete every unlocked drawing" aria-expanded={confirming} disabled={busy || !removable.length} onclick={() => (confirming = !confirming)}><Icon name="trash" /></button>
    <button class="btn icon" aria-label="Close drawing list" title="Close (Escape)" onclick={onclose}><Icon name="close" /></button>
  </div>
  <div class="head groups">
    <button class="btn" title={currentGroup ? `New group inside ${currentGroup.name}` : "New group at the top level"} disabled={busy} onclick={newGroup}>New group</button>
    <button class="btn" title="Wrap the ticked drawings and groups in a new group" disabled={busy || !picked.length} onclick={groupPicked}>Group{picked.length ? ` (${picked.length})` : ""}</button>
    <button class="btn" title={currentGroup ? `Lift the contents of ${currentGroup.name} up one level` : "Pick a group first"} disabled={busy || !currentGroup} onclick={ungroupCurrent}>Ungroup</button>
    <select aria-label="Move ticked items to" disabled={busy || !picked.length} value="" onchange={(e) => { moveTo(e.currentTarget.value); e.currentTarget.value = ""; }}>
      <option value="" disabled>Move to…</option>
      {#each targets as t (t?.g.id ?? "root")}
        <option value={t ? String(t.g.id) : "root"}>{t ? `${"  ".repeat(t.depth)}${t.g.name}` : "Top level"}</option>
      {/each}
    </select>
  </div>
  {#if confirming}
    <div class="confirm" role="alert">
      Delete {removable.length} unlocked drawing{removable.length === 1 ? "" : "s"}?
      <button class="btn danger" disabled={busy} onclick={() => { confirming = false; onchange(list.filter((d) => effectiveFlag(tree, d, "locked"))); }}>Confirm delete</button>
      <button class="btn" onclick={() => (confirming = false)}>Cancel</button>
    </div>
  {/if}
  {#if confirmGroup != null}
    {@const n = descendantDrawings(tree, confirmGroup, list).length}
    <div class="confirm" role="alert">
      Delete this group and its {n} drawing{n === 1 ? "" : "s"}? Ctrl+Z on the chart brings the drawings back.
      <button class="btn danger" disabled={busy} onclick={() => removeGroup(confirmGroup!)}>Confirm delete</button>
      <button class="btn" onclick={() => (confirmGroup = null)}>Cancel</button>
    </div>
  {/if}
  {#if rows.length || tree.groups.length}
    <ul use:reorder={{ enabled: !busy && !renaming, onmove: drop }}>
      <li class="root" data-row="-1">Top level</li>
      {#each rows as r, i (r.kind === "group" ? `g${r.g.id}` : `d${r.d.id}`)}
        {#if r.kind === "group"}
          {@const g = r.g}
          {@const off = groupFlag(tree, g.id, "hidden")}
          {@const locked = groupFlag(tree, g.id, "locked")}
          <li class="group" class:off data-row={i} style:padding-left="{r.depth * 12}px">
            <input type="checkbox" aria-label="Tick group {g.name}" checked={isPicked({ kind: "group", id: g.id })} onchange={() => togglePick({ kind: "group", id: g.id })} />
            <button class="fold" aria-label="{g.collapsed ? 'Expand' : 'Collapse'} {g.name}" aria-expanded={!g.collapsed} onclick={() => patchGroup(g.id, { collapsed: !g.collapsed })}>{g.collapsed ? "▸" : "▾"}</button>
            {#if renaming?.group && renaming.id === g.id}
              <input aria-label="Name of group" maxlength="80" bind:value={renaming.text} onblur={rename} onkeydown={(e) => { if (e.key === "Enter") rename(); else if (e.key === "Escape") { e.stopPropagation(); renaming = null; } }} use:focusInput />
            {:else}
              <button class="name" aria-pressed={current === g.id} title="Pick this group and select its drawings" onclick={() => chooseGroup(g.id)}>
                <span>{g.name}</span> <span class="count" aria-label="{r.count} items inside">{r.count}</span>
              </button>
            {/if}
            <button class="btn icon" aria-label="Rename group {g.name}" disabled={busy} title="Rename group" onclick={() => (renaming = { id: g.id, text: g.name, group: true })}><Icon name="edit" /></button>
            <button class="btn icon" title="Hide group" aria-label="Hide group {g.name}" aria-pressed={!!g.hidden} disabled={busy} onclick={() => patchGroup(g.id, { hidden: !g.hidden })}><Icon name={g.hidden ? "eyeOff" : "eye"} /></button>
            <button class="btn icon" aria-label="Lock group {g.name}" aria-pressed={!!g.locked} title="Lock group: locks every drawing inside" disabled={busy} onclick={() => patchGroup(g.id, { locked: !g.locked })}><Icon name="lock" /></button>
            <button class="btn icon danger" title="Delete group and its contents" aria-label="Delete group {g.name} and its contents" disabled={busy || locked || descendantDrawings(tree, g.id, list).some((x) => list.find((d) => d.id === x)?.locked)} onclick={() => (descendantDrawings(tree, g.id, list).length ? (confirmGroup = g.id) : removeGroup(g.id))}><Icon name="trash" /></button>
          </li>
        {:else}
          {@const d = r.d}
          {@const name = `${DRAWING_NAMES[d.kind]} ${drawingSummary(d)}`}
          {@const away = !visibleOn(d, interval)}
          <li class:off={effectiveFlag(tree, d, "hidden") || away} data-row={i} style:padding-left="{r.depth * 12}px">
            <input type="checkbox" aria-label="Tick {name}" checked={isPicked({ kind: "drawing", id: d.id })} onchange={() => togglePick({ kind: "drawing", id: d.id })} />
            {#if renaming?.id === d.id && !renaming.group}
              <input aria-label="Text of {DRAWING_NAMES[d.kind]}" maxlength="200" bind:value={renaming.text} onblur={rename} onkeydown={(e) => { if (e.key === "Enter") rename(); else if (e.key === "Escape") { e.stopPropagation(); renaming = null; } }} use:focusInput />
            {:else}
              <button class="name" aria-pressed={d.id === selected} title="Select and scroll into view" onclick={() => { current = null; onselect(d.id); }}>
                <span>{DRAWING_NAMES[d.kind]}</span> <span class="sub">{drawingSummary(d)}{away ? " · hidden on this interval" : ""}</span>
              </button>
            {/if}
            {#if d.kind === "text" || d.kind === "callout"}
              <button class="btn icon" title="Rename" aria-label="Rename {name}" disabled={busy} onclick={() => (renaming = { id: d.id, text: d.text })}><Icon name="edit" /></button>
            {/if}
            <button class="btn icon" title="Hide" aria-label="Hide {name}" aria-pressed={!!d.hidden} disabled={busy} onclick={() => patch(d.id, { hidden: !d.hidden })}><Icon name={d.hidden ? "eyeOff" : "eye"} /></button>
            <button class="btn icon" aria-label="Lock {name}" aria-pressed={!!d.locked} title="Lock: locked drawings cannot be moved, resized or deleted on the chart" disabled={busy} onclick={() => patch(d.id, { locked: !d.locked })}><Icon name="lock" /></button>
            <button class="btn icon danger" title="Delete" aria-label="Delete {name}" disabled={busy || effectiveFlag(tree, d, "locked")} onclick={() => onchange(list.filter((x) => x.id !== d.id))}><Icon name="trash" /></button>
          </li>
        {/if}
      {/each}
    </ul>
  {:else}
    <p class="empty">No drawings on this chart.</p>
  {/if}
</div>

<style>
  .object-tree {
    display: flex;
    flex-direction: column;
    gap: 4px;
    width: 350px;
    max-width: 100%;
    max-height: 280px;
    padding: 6px;
    box-sizing: border-box;
    border: 1px solid var(--faint);
    border-radius: 6px;
    background: var(--bg);
    box-shadow: var(--shadow);
    pointer-events: auto;
    cursor: default;
    font-size: 11px;
  }
  .head, .confirm, li { display: flex; align-items: center; gap: 3px; }
  .head strong { flex: 1; color: var(--text); }
  .groups { flex-wrap: wrap; }
  .groups select { font-size: 11px; max-width: 120px; }
  button {
    border: 0;
    border-radius: 4px;
    padding: 2px 5px;
    font-size: 11px;
    background: var(--bg);
    color: var(--muted);
  }
  button:hover:not(:disabled) { background: var(--surface); color: var(--text); }
  button[aria-pressed="true"] { background: var(--surface); color: var(--text); }
  button:disabled { opacity: 0.4; }
  .confirm { flex-wrap: wrap; color: var(--text); }
  ul { margin: 0; padding: 0; list-style: none; overflow-y: auto; min-height: 0; }
  li { padding: 1px 0; box-sizing: border-box; }
  li.off .name { opacity: 0.5; }
  li.root { color: var(--muted); font-size: 11px; padding: 1px 4px; }
  li.group .name span:first-child { font-weight: 600; }
  ul :global(.dragging) { opacity: 0.45; }
  ul :global(.drop-target) { outline: 1px dashed var(--accent); outline-offset: -1px; border-radius: 4px; }
  .fold { padding: 2px 3px; }
  .count { display: inline-block; min-width: 14px; padding: 0 4px; border-radius: 7px; background: var(--surface); color: var(--muted); font-size: 11px; text-align: center; }
  .name { flex: 1; min-width: 0; overflow: hidden; text-align: left; white-space: nowrap; text-overflow: ellipsis; color: var(--text); }
  .sub { color: var(--muted); }
  li input:not([type="checkbox"]) { flex: 1; min-width: 0; font-size: 11px; }
  li input[type="checkbox"] { margin: 0 2px 0 0; }
  .empty { margin: 4px 0; color: var(--muted); }
</style>
