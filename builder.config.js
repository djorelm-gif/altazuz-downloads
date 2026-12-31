// Not named electron-builder.js: Windows would run this file instead of the command.
const {
  STORE_IDENTITY_NAME = "",
  STORE_PUBLISHER = "",
  STORE_PUBLISHER_NAME = "",
  CSC_LINK = "",
} = process.env;

const config = {
  appId: "com.altazuz.printstation",
  productName: "Altazuz",
  directories: { output: "dist", buildResources: "build" },
  files: ["src/**", "package.json"],
  electronLanguages: ["he", "en-US"],
  protocols: [{ name: "Altazuz", schemes: ["com.altazuz.booth"] }],
  publish: { provider: "github", owner: "djorelm-gif", repo: "altazuz-downloads" },
  // src/updates.js: macOS updates only a signed app by itself.
  extraMetadata: { signed: Boolean(CSC_LINK) },
  win: {
    icon: "build/icon.png",
    // The installer is only for testing: it is unsigned, so Windows warns.
    // The appx goes to the Microsoft Store, which signs it.
    target: ["nsis", "appx"],
    artifactName: "altazuz-print-station.${ext}",
  },
  mac: {
    // Only Windows is asked through koffi (src/winspool.js).
    files: ["!node_modules/koffi", "!node_modules/@koromix"],
    icon: "build/icon.png",
    category: "public.app-category.photography",
    extendInfo: { NSCameraUsageDescription: "The booth takes the guests' photos with the camera." },
    entitlements: "build/entitlements.mac.plist",
    entitlementsInherit: "build/entitlements.mac.plist",
    // One file for Apple silicon and Intel.
    // The zip is what an installed app updates from.
    target: ["dmg", "zip"].map((target) => ({ target, arch: "universal" })),
    artifactName: "altazuz-print-station.${ext}",
    // With a Developer ID certificate in CSC_LINK the app is signed, and
    // notarized when the APPLE_API_* variables exist. Without one it gets a local
    // signature, and macOS asks the operator to approve it once in System Settings.
    ...(CSC_LINK ? {} : { identity: "-", hardenedRuntime: false }),
  },
  nsis: { oneClick: true, perMachine: false },
  appx: {
    applicationId: "Altazuz",
    displayName: "Altazuz",
    identityName: STORE_IDENTITY_NAME || "Altazuz.PrintStation",
    publisher: STORE_PUBLISHER || "CN=Altazuz",
    publisherDisplayName: STORE_PUBLISHER_NAME || "Altazuz",
    backgroundColor: "#05261E",
    languages: ["he-IL", "en-US"],
    capabilities: ["runFullTrust", "webcam"],
  },
};

export default config;
