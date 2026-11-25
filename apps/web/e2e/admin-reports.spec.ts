import { expect, test, type Browser } from "@playwright/test";
import {
  createRestaurant,
  loginAsAdmin,
  registerDiner,
  registerOwner,
  restaurantForm,
  verifyRestaurantAsAdmin,
} from "./helpers";

const DISH = "Plato reportado";

/** Restaurante propio, publicado y verificado, con un plato. Así no se tocan los platos del seed. */
async function setupRestaurant(browser: Browser) {
  const owner = await browser.newPage();
  await registerOwner(owner);
  const { name, url } = await createRestaurant(owner);
  const slug = await restaurantForm(owner).getByLabel("Dirección de la carta").inputValue();

  await owner.goto(`${url}/platos/nuevo`);
  const dishForm = owner.getByRole("form", { name: "Datos del plato" });
  await dishForm.getByLabel("Nombre del plato").fill(DISH);
  await dishForm.getByRole("button", { name: "Crear plato" }).click();
  await expect(owner).toHaveURL(/\/platos\/[0-9a-f-]{36}$/);

  await owner.goto(url);
  await owner.getByRole("button", { name: "Publicar carta" }).click();
  await expect(owner.getByText("Publicado", { exact: true })).toBeVisible();
  await verifyRestaurantAsAdmin(url);
  return { name, slug, owner };
}

test.describe("avisos de errores (administración)", () => {
  test("el admin ve el aviso sin saber quién lo envió, oculta el plato y lo resuelve", async ({
    browser,
  }) => {
    const { name, slug } = await setupRestaurant(browser);

    const diner = await browser.newPage();
    const dinerEmail = await registerDiner(diner);
    await diner.goto(`/r/${slug}`);
    const details = `Texto del aviso ${Date.now()}`;
    await diner.getByRole("button", { name: "Avisar de un error", exact: true }).first().click();
    const form = diner.getByRole("form", { name: `Avisar de un error en ${DISH}` });
    await form.getByLabel("Contiene un alérgeno que no figura").check();
    await form.getByLabel(/Cuéntanos más/).fill(details);
    await form.getByRole("button", { name: "Enviar aviso" }).click();
    await expect(diner.getByRole("status").filter({ hasText: "Gracias." })).toBeVisible();

    const admin = await browser.newPage();
    await loginAsAdmin(admin);
    await admin
      .getByRole("navigation", { name: "Secciones de administración" })
      .getByRole("link", { name: "Avisos de errores" })
      .click();
    await expect(admin).toHaveURL(/\/admin\/reportes$/);

    const group = admin.getByRole("article", { name: new RegExp(name) });
    await expect(group).toContainText(DISH);
    await expect(group).toContainText("Contiene un alérgeno que no figura");
    await expect(group).toContainText(details);
    await expect(admin.getByText(dinerEmail)).toHaveCount(0);

    // Ocultar el plato: desaparece de la carta pública hasta que el admin lo muestre.
    await group.getByRole("button", { name: "Ocultar plato" }).click();
    await expect(group).toContainText("Plato oculto");
    await diner.reload();
    await expect(diner.getByRole("heading", { name: DISH })).toHaveCount(0);
    await group.getByRole("button", { name: "Mostrar plato" }).click();
    await expect(group.getByRole("button", { name: "Ocultar plato" })).toBeVisible();
    await diner.reload();
    await expect(diner.getByRole("heading", { name: DISH })).toBeVisible();

    // Resolver el aviso lo saca de los pendientes.
    await group.getByRole("button", { name: "Marcar como resuelto" }).click();
    await expect(admin.getByRole("article", { name: new RegExp(name) })).toHaveCount(0);
    await admin.getByRole("link", { name: "Resueltos" }).click();
    await expect(admin.getByRole("article", { name: new RegExp(name) })).toContainText("Resuelto");
  });
});
