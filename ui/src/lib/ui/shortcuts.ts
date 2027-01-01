import { groupActions, keyLabel, type Category } from "./keybinds";
import type { Keybinds } from "../types";

export interface ShortcutRow { label: string; keys: string }

const FIXED: { category: Category; label: string; keys: string }[] = [
  { category: "general", label: "Back / forward through symbols", keys: "Alt+Left / Alt+Right" },
  { category: "general", label: "Close a dialog, leave zen mode, replay or practice", keys: "Esc" },
  { category: "chart", label: "Play / pause bar replay", keys: "Space" },
  { category: "chart", label: "Step bar replay", keys: "Left / Right" },
  { category: "draw", label: "Undo / redo drawings", keys: "Ctrl+Z / Ctrl+Shift+Z" },
  { category: "draw", label: "Delete the selected drawing", keys: "Delete / Backspace" },
  { category: "draw", label: "Copy / paste / clone a drawing", keys: "Ctrl+C / Ctrl+V / Ctrl+D" },
  { category: "draw", label: "Finish a polyline", keys: "Enter" },
];

export function shortcutGroups(binds: Keybinds, query = ""): { label: string; rows: ShortcutRow[] }[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return groupActions()
    .map((g) => {
      const rows = [
        ...g.actions.map((a) => ({ label: a.label, keys: binds[a.id] ? keyLabel(binds[a.id]) : "" })),
        ...FIXED.filter((f) => f.category === g.id).map(({ label, keys }) => ({ label, keys })),
      ].filter((r) => words.every((w) => `${g.label} ${r.label} ${r.keys}`.toLowerCase().includes(w)));
      return { label: g.label, rows };
    })
    .filter((g) => g.rows.length);
}
