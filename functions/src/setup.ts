// Imported first by index.ts: ES imports are evaluated in order, so global options
// must be set before any module that declares a function is loaded.
import { setGlobalOptions } from "firebase-functions/v2";
import { initializeApp } from "firebase-admin/app";
import { REGION } from "./shared/config.js";

initializeApp();
setGlobalOptions({ region: REGION, maxInstances: 5 });
