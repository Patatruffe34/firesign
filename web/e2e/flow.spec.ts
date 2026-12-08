import { expect, test, type Page } from "@playwright/test";
import { fileURLToPath } from "node:url";

const FIXTURE = fileURLToPath(new URL("./fixtures/contrat.pdf", import.meta.url));
const FS = "http://127.0.0.1:8080/v1/projects/demo-firesign/databases/(default)/documents";
const ADMIN = { Authorization: "Bearer owner" }; // emulator admin bypass

async function loginOwner(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email de test").fill("owner@example.test");
  await page.getByRole("button", { name: "Entrer" }).click();
  await page.waitForURL("/");
}

async function drawSignature(page: Page) {
  const canvas = page.getByLabel("Zone de dessin de la signature");
  const b = (await canvas.boundingBox())!;
  await page.mouse.move(b.x + 40, b.y + b.height * 0.6);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) await page.mouse.move(b.x + 40 + i * 18, b.y + b.height * (0.6 - 0.25 * Math.sin(i / 2)), { steps: 2 });
  await page.mouse.up();
  await page.getByRole("button", { name: "Valider" }).click();
}

async function placeField(page: Page, group: "Pour vous" | "Pour Zoë Martin", type: "Signature" | "Date" | "Texte", pageNo: number, x: number, y: number) {
  const grp = page.locator("section div.mb-3").filter({ hasText: group });
  await grp.getByRole("button", { name: type, exact: true }).click();
  const target = page.locator(`[data-page="${pageNo}"] [data-overlay]`);
  await target.scrollIntoViewIfNeeded();
  await target.click({ position: { x, y } });
}

async function latestInviteLink(): Promise<string> {
  const res = await (await fetch(`${FS}/_outbox?pageSize=100`, { headers: ADMIN })).json();
  const invites = (res.documents ?? [])
    .map((d: any) => ({ text: d.fields.text.stringValue as string, at: d.createTime as string, subject: d.fields.subject.stringValue as string }))
    .filter((m: any) => m.subject.includes("vous invite"))
    .sort((a: any, b: any) => a.at.localeCompare(b.at));
  const m = /http:\/\/localhost:5180(\/s\/[^\s]+)/.exec(invites.at(-1).text);
  return m![1];
}

/** Owner creates a document with zones for both parties, signs and sends it. Returns the signer link path. */
async function createAndSend(page: Page, title: string): Promise<string> {
  await loginOwner(page);
  await page.getByRole("link", { name: "Nouveau", exact: true }).click();
  await page.getByLabel("Fichier PDF").setInputFiles(FIXTURE);
  await page.getByLabel("Titre du document").fill(title);
  await page.getByLabel("Nom", { exact: true }).fill("Zoë Martin");
  await page.getByLabel("Email", { exact: true }).fill("signer@example.test");
  await page.getByRole("button", { name: /Placer les zones/ }).click();
  await expect(page.locator("[data-page]")).toHaveCount(2);

  await placeField(page, "Pour vous", "Signature", 1, 160, 730);
  await drawSignature(page);                                   // dialog opens right after placing an owner signature
  await placeField(page, "Pour vous", "Date", 2, 300, 200);    // rotated page
  await placeField(page, "Pour Zoë Martin", "Signature", 1, 560, 730);
  await placeField(page, "Pour Zoë Martin", "Date", 1, 560, 790);

  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Signer et envoyer" }).click();
  await page.waitForURL("/");
  await expect(page.getByTestId("doc-row").filter({ hasText: title })).toContainText("En attente");
  return latestInviteLink();
}

test("owner sends, signer signs, final PDF is produced", async ({ page, browser }) => {
  const title = `Contrat e2e ${Date.now()}`;
  const firstLink = await createAndSend(page, title);

  // owner can open a pending document's details
  await page.getByRole("link", { name: title }).click();
  await expect(page.getByText("Historique")).toBeVisible();
  await expect(page.getByText("Envoyé à Zoë Martin")).toBeVisible();
  await expect(page.locator("[data-page] canvas")).toHaveCount(2);

  // owner resends the invitation: a new link replaces the first one
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Renvoyer" }).click();
  await expect(page.getByRole("status")).toContainText("Invitation renvoyée à signer@example.test");
  await expect(page.getByText("Invitation renvoyée à Zoë Martin")).toBeVisible();
  const link = await latestInviteLink();
  expect(link).not.toBe(firstLink);
  await page.getByRole("navigation").getByRole("link", { name: "Documents" }).click();

  const signer = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  await signer.goto(firstLink);
  await expect(signer.getByText("Ce lien n'est plus valide.")).toBeVisible();
  await signer.goto("about:blank");
  await signer.goto(link);
  await expect(signer.getByRole("heading", { name: title })).toBeVisible();
  expect(signer.url()).not.toContain("#t="); // token removed from the address bar
  await expect(signer.locator("[data-page] canvas")).toHaveCount(2);
  await signer.locator('[data-page="1"]').screenshot({ path: "test-results/preview-page1.png" });
  await signer.locator('[data-page="2"]').screenshot({ path: "test-results/preview-page2-rotated.png" });
  await signer.locator('[data-role="signer"][aria-label^="Signature"]').click();
  await drawSignature(signer);
  await signer.getByLabel("J'ai lu le document").check();
  await signer.getByRole("button", { name: "Signer", exact: true }).click();
  await expect(signer.getByText("Merci, c'est signé.")).toBeVisible();

  const row = page.getByTestId("doc-row").filter({ hasText: title });
  await expect(row).toContainText("Signé");
  await expect(row.getByRole("button", { name: "Télécharger" })).toBeVisible();

  // link is dead once used (fresh page: same path + hash would not reload)
  const again = await signer.context().newPage();
  await again.goto(link);
  await expect(again.getByText("Ce lien n'est plus valide.")).toBeVisible();
});

test("tampered link shows a generic error", async ({ page, browser }) => {
  const link = await createAndSend(page, `Contrat lien ${Date.now()}`);
  const signer = await (await browser.newContext()).newPage();
  await signer.goto(link.replace(/#t=(.)/, (_, c) => `#t=${c === "A" ? "B" : "A"}`));
  await expect(signer.getByText("Ce lien n'est plus valide.")).toBeVisible();
});

test("a temporary signing limit can be retried without losing the link", async ({ page, browser }) => {
  const title = `Contrat retry ${Date.now()}`;
  const link = await createAndSend(page, title);
  const signer = await (await browser.newContext()).newPage();
  let throttled = true;
  await signer.route("**/getSigningSession", async (route) => {
    if (route.request().method() !== "POST" || !throttled) return route.continue();
    await route.fulfill({
      status: 429,
      contentType: "application/json",
      headers: { "Access-Control-Allow-Origin": "*" },
      body: JSON.stringify({ error: { status: "RESOURCE_EXHAUSTED", message: "Trop de demandes. Patientez une minute puis réessayez." } }),
    });
  });
  await signer.goto(link);
  await expect(signer.getByRole("alert")).toContainText("Trop de demandes");
  await expect(signer.getByText("Ce lien n'est plus valide.")).toHaveCount(0);
  expect(signer.url()).not.toContain("#t=");
  throttled = false;
  await signer.getByRole("button", { name: "Réessayer" }).click();
  await expect(signer.getByRole("heading", { name: title })).toBeVisible();
  await expect(signer.locator("[data-page] canvas")).toHaveCount(2);
});

test("signer can sign on a phone", async ({ page, browser }) => {
  const title = `Contrat mobile ${Date.now()}`;
  const link = await createAndSend(page, title);
  const phone = await (await browser.newContext({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true })).newPage();
  await phone.goto(link);
  await phone.locator('[data-role="signer"][aria-label^="Signature"]').click();
  await drawSignature(phone);
  await phone.getByLabel("J'ai lu le document").check();
  await phone.getByRole("button", { name: "Signer", exact: true }).click();
  await expect(phone.getByText("Merci, c'est signé.")).toBeVisible();
  await expect(page.getByTestId("doc-row").filter({ hasText: title })).toContainText("Signé");
});
