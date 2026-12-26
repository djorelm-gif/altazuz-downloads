const tabs = [...document.querySelectorAll("[data-tab]")];
for (const tab of tabs) {
  tab.addEventListener("click", () => window.omypicSetup.selectTab(tab.dataset.tab));
}
window.omypicSetup.onTab((active) => {
  for (const tab of tabs) tab.setAttribute("aria-selected", String(tab.dataset.tab === active));
});
