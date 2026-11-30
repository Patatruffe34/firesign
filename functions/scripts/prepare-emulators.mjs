import { writeFileSync } from "node:fs";

// The emulator must never fetch the production Gmail secret. Preserve any local override.
try {
  writeFileSync(new URL("../.secret.local", import.meta.url), "GMAIL_APP_PASSWORD=emulator-dummy\n", { flag: "wx" });
} catch (error) {
  if (error.code !== "EEXIST") throw error;
}
