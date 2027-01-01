import * as Tabs from "./webTabs";

export const web = $state<{ state: Tabs.WebState }>({ state: { tabs: [], active: null } });

export function openWeb(url: string, title?: string) {
  web.state = Tabs.openTab(web.state, url, title);
}

export function showWeb(id: number | null) {
  web.state = { ...web.state, active: id };
}

export function closeWeb(id: number) {
  web.state = Tabs.closeTab(web.state, id);
}

export function renameWeb(title: string) {
  web.state = Tabs.renameTab(web.state, web.state.active, title);
}
