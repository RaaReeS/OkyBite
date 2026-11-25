import { expect, test } from "@playwright/test";
import { createRestaurant, registerDiner, registerOwner } from "./helpers";

type Export = {
  account: { email: string };
  restaurants: { name: string }[];
};

test.describe("exportar mis datos", () => {
  test("el comensal descarga un JSON con sus datos desde Mi cuenta", async ({ page }) => {
    await registerDiner(page);
    await page.goto("/comensal/cuenta");

    const link = page.getByRole("link", { name: "Descargar mis datos" });
    await expect(link).toHaveAttribute("href", "/mis-datos");
    await expect(page.getByText(/Este archivo contiene tus datos de salud/)).toBeVisible();

    const [download] = await Promise.all([page.waitForEvent("download"), link.click()]);
    expect(download.suggestedFilename()).toMatch(/^safebite-datos-\d{4}-\d{2}-\d{2}\.json$/);
  });

  test("la respuesta es un JSON sin caché con el email de la cuenta", async ({ page }) => {
    const email = await registerDiner(page);
    const response = await page.request.get("/mis-datos");
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain("application/json");
    expect(response.headers()["cache-control"]).toContain("no-store");
    const data = (await response.json()) as Export;
    expect(data.account.email).toBe(email);
    expect(data.restaurants).toEqual([]);
  });

  test("sin sesión responde 401 y no redirige", async ({ playwright }) => {
    const anonymous = await playwright.request.newContext({ baseURL: "http://localhost:3000" });
    const response = await anonymous.get("/mis-datos", { maxRedirects: 0 });
    expect(response.status()).toBe(401);
    await anonymous.dispose();
  });

  test("la cuarta descarga del día se rechaza con 429", async ({ page }) => {
    await registerDiner(page);
    for (let i = 0; i < 3; i += 1) {
      expect((await page.request.get("/mis-datos")).status()).toBe(200);
    }
    const response = await page.request.get("/mis-datos");
    expect(response.status()).toBe(429);
    expect(await response.text()).toContain("Has descargado tus datos demasiadas veces");
  });

  test("el dueño la descarga desde el panel e incluye su restaurante", async ({ page }) => {
    await registerOwner(page);
    const { name } = await createRestaurant(page);
    await page.goto("/panel");
    await expect(page.getByRole("link", { name: "Descargar mis datos" })).toHaveAttribute(
      "href",
      "/mis-datos",
    );

    const data = (await (await page.request.get("/mis-datos")).json()) as Export;
    expect(data.restaurants.map((restaurant) => restaurant.name)).toEqual([name]);
  });
});
