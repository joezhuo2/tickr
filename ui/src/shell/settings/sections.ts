import type { Workspace } from "../state/workspace.svelte";
import { createData } from "./data.svelte";
import { createDisplay } from "./display.svelte";
import { createBackup } from "./backup.svelte";
import { createHotkeys } from "./hotkeys.svelte";
import { createNotifications } from "./notifications.svelte";
import { createChart } from "./chart.svelte";
import { createConnections } from "./connections.svelte";
import { createAi } from "./ai.svelte";

export interface Sections {
  data: ReturnType<typeof createData>;
  display: ReturnType<typeof createDisplay>;
  backup: ReturnType<typeof createBackup>;
  hotkeys: ReturnType<typeof createHotkeys>;
  notifications: ReturnType<typeof createNotifications>;
  chart: ReturnType<typeof createChart>;
  connections: ReturnType<typeof createConnections>;
  ai: ReturnType<typeof createAi>;
}

export function createSections(app: Workspace): Sections {
  const s = {} as Sections;
  s.data = createData();
  s.display = createDisplay(app);
  s.backup = createBackup();
  s.hotkeys = createHotkeys(app);
  s.notifications = createNotifications();
  s.chart = createChart(app);
  s.connections = createConnections();
  s.ai = createAi(s);
  return s;
}
