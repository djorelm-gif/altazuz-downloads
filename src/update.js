const part = (id) => document.getElementById(id);
const progress = document.querySelector("progress");
const byItself = window.pageOption("by-itself") === "1";
let later = window.pageOption("later") === "1";

function show(running) {
  progress.hidden = !running;
  part("now").hidden = running || !byItself;
  part("later").hidden = running || !later;
}

part("text").textContent = window.pageText(byItself ? "update.text" : "update.manual");
part("download").hidden = byItself;
show(false);

part("now").addEventListener("click", async () => {
  part("text").textContent = window.pageText("update.running");
  part("download").hidden = true;
  show(true);
  // When it works, the app closes before an answer comes.
  if (await window.omypicSetup.update()) return;
  part("text").textContent = window.pageText("update.failed");
  part("download").hidden = false;
  // Without internet nobody is kept out.
  later = true;
  show(false);
});
part("download").addEventListener("click", () => window.omypicSetup.download());
part("later").addEventListener("click", () => window.omypicSetup.later());
window.omypicSetup.onProgress((percent) => {
  progress.value = percent;
});
