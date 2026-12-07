import { button, el } from "./ui";

export function editorTabs(
  prefix: string,
  label: string,
  labels: string[],
  panels: HTMLElement[],
  onSelect?: (index: number) => void,
) {
  const tabs = el("div", "kmv-editor-tabs");
  tabs.setAttribute("role", "tablist");
  tabs.setAttribute("aria-label", label);
  const selectPanel = (index: number) => {
    panels.forEach((panel, i) => {
      panel.hidden = i !== index;
      const tab = tabs.children[i] as HTMLButtonElement;
      tab.tabIndex = i === index ? 0 : -1;
      tab.setAttribute("aria-selected", String(i === index));
    });
    onSelect?.(index);
  };
  labels.forEach((label, i) => {
    const tab = button(label, () => selectPanel(i)),
      panel = panels[i];
    tab.id = prefix + "-tab-" + i;
    panel.id = prefix + "-panel-" + i;
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-controls", panel.id);
    panel.setAttribute("role", "tabpanel");
    panel.setAttribute("aria-labelledby", tab.id);
    tab.addEventListener("keydown", (event) => {
      if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key))
        return;
      event.preventDefault();
      const next =
        event.key === "Home"
          ? 0
          : event.key === "End"
            ? panels.length - 1
            : (i + (event.key === "ArrowRight" ? 1 : -1) + panels.length) %
              panels.length;
      selectPanel(next);
      (tabs.children[next] as HTMLElement).focus();
    });
    tabs.append(tab);
  });
  const tabSection = el("div", "kmv-tab-section");
  tabSection.append(tabs, ...panels);
  selectPanel(0);
  return { tabSection, selectPanel };
}
