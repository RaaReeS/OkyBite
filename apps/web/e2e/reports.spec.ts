import { expect, test, type Page } from "@playwright/test";
import { registerDiner } from "./helpers";

// Restaurante del seed (publicado y verificado). Cada test usa un comensal nuevo:
// los límites y los avisos abiertos son por usuario.
const MENU = "/r/la-huerta-demo";

function dishCard(page: Page, name: string) {
  return page.getByRole("listitem").filter({ has: page.getByRole("heading", { name }) });
}

function reportForm(page: Page, name: string) {
  return page.getByRole("form", { name: `Avisar de un error en ${name}` });
}

test.describe("avisar de un error en un plato", () => {
  test("sin sesión invita a iniciar sesión", async ({ page }) => {
    await page.goto(MENU);
    const link = dishCard(page, "Pan con tomate").getByRole("link", {
      name: "Inicia sesión para avisar de un error",
    });
    await expect(link).toHaveAttribute("href", /\/login\?next=%2Fr%2Fla-huerta-demo$/);
  });

  test("el comensal envía un aviso con motivo y texto opcional", async ({ page }) => {
    await registerDiner(page);
    await page.goto(MENU);

    await dishCard(page, "Pan con tomate")
      .getByRole("button", { name: "Avisar de un error" })
      .click();
    const form = reportForm(page, "Pan con tomate");
    await expect(form).toContainText("No incluyas datos de salud");

    await form.getByLabel("Contiene un alérgeno que no figura").check();
    await form.getByLabel(/Cuéntanos más/).fill("Lleva frutos secos en la salsa");
    await form.getByRole("button", { name: "Enviar aviso" }).click();

    await expect(dishCard(page, "Pan con tomate").getByRole("status")).toHaveText(
      "Gracias. Hemos recibido tu aviso y lo revisaremos.",
    );
  });

  test("el motivo es obligatorio también en el servidor", async ({ page }) => {
    await registerDiner(page);
    await page.goto(MENU);

    await dishCard(page, "Pan con tomate")
      .getByRole("button", { name: "Avisar de un error" })
      .click();
    const form = reportForm(page, "Pan con tomate");
    // Se salta la validación del navegador para comprobar la del servidor.
    await form.evaluate((element) => element.setAttribute("novalidate", ""));
    await form.getByRole("button", { name: "Enviar aviso" }).click();
    await expect(form).toContainText("Elige un motivo.");
  });

  test("un segundo aviso abierto del mismo plato se rechaza", async ({ page }) => {
    await registerDiner(page);
    await page.goto(MENU);

    for (const attempt of [1, 2]) {
      await dishCard(page, "Pan con tomate")
        .getByRole("button", { name: "Avisar de un error" })
        .click();
      const form = reportForm(page, "Pan con tomate");
      await form.getByLabel("Otro dato incorrecto (precio, ingredientes…)").check();
      await form.getByRole("button", { name: "Enviar aviso" }).click();
      if (attempt === 1) {
        await expect(dishCard(page, "Pan con tomate").getByRole("status")).toBeVisible();
        await page.reload();
      } else {
        await expect(form).toContainText("Ya avisaste de este plato. Lo estamos revisando.");
      }
    }
  });

  test("se puede avisar de un error en toda la carta", async ({ page }) => {
    await registerDiner(page);
    await page.goto(MENU);

    await page.getByRole("button", { name: "Avisar de un error en la carta" }).click();
    const form = page.getByRole("form", { name: "Avisar de un error en la carta" });
    await form.getByLabel("Otro motivo").check();
    await form.getByRole("button", { name: "Enviar aviso" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Gracias." })).toBeVisible();
  });
});
