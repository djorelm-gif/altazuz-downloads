// The texts of the app's own pages. The site brings its own.
const HE = {
  "tabs.manage": "ניהול",
  "tabs.magnets": "מגנטים",
  "tabs.print": "הדפסה",
  "setup.title": "חיבור באמצעות קישור",
  "setup.label": "הדביקו את הקישור של תחנת ההדפסה שבדף האירוע",
  "setup.button": "חיבור",
  "setup.back": "כניסה עם החשבון",
  "setup.wrong": "הקישור לא מתאים. העתיקו אותו שוב מדף האירוע.",
  "offline.title": "מחכים לאינטרנט",
  "offline.text": "ברגע שיהיה חיבור נמשיך אוטומטית.",
  "offline.button": "לנסות עכשיו",
  "offline.magnets": "מגנטים, בלי אינטרנט",
  "update.title": "צריך לעדכן את התוכנה",
  "update.text": "יש גרסה חדשה. העדכון לוקח רגע, ובסיום התוכנה תיפתח מעצמה.",
  "update.manual": "יש גרסה חדשה. הורידו אותה מהאתר והתקינו במקום הקודמת.",
  "update.now": "עדכון עכשיו",
  "update.download": "להורדה מהאתר",
  "update.later": "אחרי האירוע",
  "update.running": "מורידים את הגרסה החדשה",
  "update.failed": "העדכון לא ירד. בדקו את האינטרנט ונסו שוב, או הורידו מהאתר.",
};
const EN = {
  "tabs.manage": "Manage",
  "tabs.magnets": "Magnets",
  "tabs.print": "Printing",
  "setup.title": "Connect with a link",
  "setup.label": "Paste the print station link from the event page",
  "setup.button": "Connect",
  "setup.back": "Sign in to your account",
  "setup.wrong": "This link doesn't fit. Copy it again from the event page.",
  "offline.title": "Waiting for the internet",
  "offline.text": "We'll go on by ourselves once you're connected.",
  "offline.button": "Try now",
  "offline.magnets": "Magnets, without internet",
  "update.title": "Time to update the app",
  "update.text": "There is a new version. It takes a moment, and the app opens again by itself.",
  "update.manual": "There is a new version. Download it from the site and install it over this one.",
  "update.now": "Update now",
  "update.download": "Download from the site",
  "update.later": "After the event",
  "update.running": "Downloading the new version",
  "update.failed": "The update didn't download. Check the internet connection and try again, or download it from the site.",
};

const query = new URLSearchParams(location.search);
const hebrew = query.get("lang") !== "en";
const texts = hebrew ? HE : EN;
document.documentElement.lang = hebrew ? "he" : "en";
document.documentElement.dir = hebrew ? "rtl" : "ltr";
for (const part of document.querySelectorAll("[data-text]")) {
  part.textContent = texts[part.dataset.text];
}
window.pageText = (name) => texts[name];
window.pageOption = (name) => query.get(name);
