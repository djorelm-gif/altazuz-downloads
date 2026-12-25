const form = document.querySelector("form");
const message = document.querySelector("[role=alert]");

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  message.textContent = "";
  const accepted = await window.omypicSetup.connect(form.elements.link.value);
  if (!accepted) message.textContent = "הקישור לא מתאים. העתיקו אותו שוב מדף האירוע.";
});
