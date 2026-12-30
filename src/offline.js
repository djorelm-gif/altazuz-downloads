const retry = () => window.omypicSetup.retry();
document.getElementById("retry").addEventListener("click", retry);
const magnets = document.getElementById("magnets");
magnets.hidden = window.pageOption("magnets") !== "1";
magnets.addEventListener("click", () => window.omypicSetup.magnets());
setTimeout(retry, 10_000);
