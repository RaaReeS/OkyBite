import { expect, test, type Page } from "@playwright/test";
import { createRestaurant, registerOwner } from "./helpers";

async function createDish(page: Page, restaurantUrl: string, name: string, price: string) {
  await page.goto(`${restaurantUrl}/platos/nuevo`);
  const form = page.getByRole("form", { name: "Datos del plato" });
  await form.getByLabel("Nombre del plato").fill(name);
  await form.getByLabel(/^Precio/).fill(price);
  await form.getByRole("button", { name: "Crear plato" }).click();
  await expect(page).toHaveURL(/\/platos\/[0-9a-f-]{36}$/);
  return page.url();
}

function history(page: Page) {
  return page.getByRole("list", { name: "Cambios de la carta" });
}

test.describe("historial de cambios de la carta", () => {
  test("registra el alta y los cambios de un plato, de más reciente a más antiguo", async ({
    page,
  }) => {
    await registerOwner(page);
    const { url } = await createRestaurant(page);
    const dishUrl = await createDish(page, url, "Brownie", "6");

    const form = page.getByRole("form", { name: "Datos del plato" });
    await form.getByLabel(/^Precio/).fill("6,50");
    await form.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(form.getByRole("status")).toHaveText("Cambios guardados.");
    expect(dishUrl).toContain("/platos/");

    await page.goto(url);
    await page.getByRole("link", { name: "Historial de cambios" }).click();
    await expect(page).toHaveURL(/\/historial$/);

    const items = history(page).getByRole("listitem");
    await expect(items).toHaveCount(2);
    await expect(items.nth(0)).toContainText("Plato «Brownie» modificado");
    await expect(items.nth(0)).toContainText("precio");
    await expect(items.nth(0)).toContainText("6,50");
    await expect(items.nth(0)).toContainText("Tú");
    await expect(items.nth(1)).toContainText("Plato creado: Brownie");
  });

  test("guardar los alérgenos sin cambiarlos no añade entradas", async ({ page }) => {
    await registerOwner(page);
    const { url } = await createRestaurant(page);
    await createDish(page, url, "Tarta", "5");

    const editor = page.getByRole("form", { name: "Alérgenos" });
    await editor
      .getByRole("group", { name: "Cereales con gluten", exact: true })
      .getByText("Contiene", { exact: true })
      .click();
    await editor.getByRole("button", { name: "Guardar alérgenos" }).click();
    await expect(editor.getByRole("status").first()).toHaveText("Alérgenos guardados.");
    await editor.getByRole("button", { name: "Guardar alérgenos" }).click();
    await expect(editor.getByRole("status").first()).toHaveText("Alérgenos guardados.");

    await page.goto(`${url}/historial`);
    const allergenEntries = history(page)
      .getByRole("listitem")
      .filter({ hasText: /alérgeno/i });
    await expect(allergenEntries).toHaveCount(1);
    await expect(allergenEntries.first()).toContainText(
      "Tarta: alérgeno «Cereales con gluten» declarado: Contiene",
    );
  });

  test("el historial de otro dueño da 404 y no ofrece editar ni borrar", async ({
    page,
    browser,
  }) => {
    await registerOwner(page);
    const { url } = await createRestaurant(page);
    await createDish(page, url, "Flan", "3");

    await page.goto(`${url}/historial`);
    await expect(
      page.getByRole("button", { name: /editar|borrar|eliminar|deshacer/i }),
    ).toHaveCount(0);

    const other = await browser.newContext();
    const otherPage = await other.newPage();
    await registerOwner(otherPage);
    const response = await otherPage.goto(`${url}/historial`);
    await expect(otherPage.getByText("Brownie")).toHaveCount(0);
    await expect(otherPage.getByText("Flan")).toHaveCount(0);
    expect(response?.status()).toBe(200); // los 404 en streaming responden 200 con la página de «no encontrado»
    await expect(otherPage.getByRole("heading", { name: "Página no encontrada" })).toBeVisible();
    await other.close();
  });
});
