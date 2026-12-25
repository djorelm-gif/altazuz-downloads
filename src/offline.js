const retry = () => window.omypicSetup.retry();
document.querySelector("button").addEventListener("click", retry);
setTimeout(retry, 10_000);
