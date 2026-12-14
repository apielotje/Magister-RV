/* Klik op het extensie-icoon of de sneltoets: het dashboard openen of sluiten op het actieve Magister-tabblad. */
const wissel = (tab) => { if (tab?.id && /\.magister\.net\//.test(tab.url || "")) chrome.tabs.sendMessage(tab.id, { type: "arv:wissel" }).catch(() => {}); };
chrome.action.onClicked.addListener(wissel);
chrome.commands.onCommand.addListener(async (cmd) => {
  if (cmd !== "wissel-dashboard") return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  wissel(tab);
});
