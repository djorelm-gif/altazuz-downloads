const form = document.querySelector("form");
const message = document.querySelector("[role=alert]");

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  message.textContent = "";
  const accepted = await window.omypicSetup.connect(form.elements.link.value);
  if (!accepted) message.textContent = window.pageText("setup.wrong");
});
document.querySelector(".quiet").addEventListener("click", () => window.omypicSetup.pick());
