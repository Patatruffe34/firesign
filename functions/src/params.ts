import { defineSecret, defineString } from "firebase-functions/params";
export const OWNER_EMAIL = defineString("OWNER_EMAIL");
export const GMAIL_USER = defineString("GMAIL_USER");
export const APP_URL = defineString("APP_URL");
export const GMAIL_APP_PASSWORD = defineSecret("GMAIL_APP_PASSWORD");
