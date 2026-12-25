// Not named electron-builder.js: Windows would run this file instead of the command.
const {
  STORE_IDENTITY_NAME = "",
  STORE_PUBLISHER = "",
  STORE_PUBLISHER_NAME = "",
  CSC_LINK = "",
} = process.env;

const config = {
  appId: "com.altazuz.printstation",
  productName: "Altazuz Print Station",
  directories: { output: "dist", buildResources: "build" },
  files: ["src/**", "package.json"],
  electronLanguages: ["he", "en-US"],
  win: {
    icon: "build/icon.png",
    // The installer is only for testing: it is unsigned, so Windows warns.
    // The appx goes to the Microsoft Store, which signs it.
    target: ["nsis", "appx"],
    artifactName: "altazuz-print-station.${ext}",
  },
  mac: {
    icon: "build/icon.png",
    category: "public.app-category.photography",
    // One file for Apple silicon and Intel.
    target: [{ target: "dmg", arch: "universal" }],
    artifactName: "altazuz-print-station.${ext}",
    // With a Developer ID certificate in CSC_LINK the app is signed, and
    // notarized when the APPLE_API_* variables exist. Without one it gets a local
    // signature, and macOS asks the operator to approve it once in System Settings.
    ...(CSC_LINK ? {} : { identity: "-", hardenedRuntime: false }),
  },
  nsis: { oneClick: true, perMachine: false },
  appx: {
    applicationId: "Altazuz",
    displayName: "Altazuz Print Station",
    identityName: STORE_IDENTITY_NAME || "Altazuz.PrintStation",
    publisher: STORE_PUBLISHER || "CN=Altazuz",
    publisherDisplayName: STORE_PUBLISHER_NAME || "Altazuz",
    backgroundColor: "#05261E",
    languages: ["he-IL", "en-US"],
  },
};

export default config;
