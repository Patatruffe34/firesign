import { cpSync } from "node:fs";

// Fail the build if a required PDF font or its license cannot be packaged.
cpSync(new URL("../src/lib/fonts/", import.meta.url), new URL("../lib/lib/fonts/", import.meta.url), { recursive: true });
