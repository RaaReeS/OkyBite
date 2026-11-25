import { expect, test, type Browser } from "@playwright/test";
import {
  createPublishedRestaurantWithDish,
  registerDiner,
  registerOwner,
  setDishHiddenAsAdmin,
} from "./helpers";

const DISH = "Plato avisado";

/** Un comensal nuevo avisa de un error en el plato. Devuelve su email. */
async function reportAsNewDiner(browser: Browser, slug: string, reason: string) {
  const page = await browser.newPage();
  const email = await registerDiner(page);
  await page.goto(`/r/${slug}`);
  await page.getByRole("button", { name: "Avisar de un error", exact: true }).first().click();
  const form = page.getByRole("form", { name: `Avisar de un error en ${DISH}` });
  await form.getByLabel(reason).check();
  await form.getByLabel(/Cuéntanos más/).fill("Texto privado del comensal");
  await form.getByRole("button", { name: "Enviar aviso" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Gracias." })).toBeVisible();
  await page.close();
  return email;
}

function dishRow(page: import("@playwright/test").Page) {
  return page.getByRole("list", { name: "Platos" }).getByRole("listitem").filter({ hasText: DISH });
}

test.describe("avisos de errores en el panel del restaurante", () => {
  test("el dueño ve un aviso anónimo de los motivos graves, sin autor ni texto", async ({
    browser,
  }) => {
    const { owner, url, slug } = await createPublishedRestaurantWithDish(browser, DISH);

    // Un motivo leve no avisa al restaurante.
    await reportAsNewDiner(browser, slug, "Otro dato incorrecto (precio, ingredientes…)");
    await owner.goto(`${url}/platos`);
    await expect(dishRow(owner)).toBeVisible();
    await expect(owner.getByText(/ha avisado de un posible error/)).toHaveCount(0);

    // Un motivo grave sí.
    const dinerEmail = await reportAsNewDiner(browser, slug, "Contiene un alérgeno que no figura");
    await owner.goto(`${url}/platos`);
    const row = dishRow(owner);
    await expect(row).toContainText("1 persona ha avisado de un posible error en este plato");
    await expect(row).toContainText("Contiene un alérgeno que no figura");
    await expect(row).toContainText("Revisa su declaración y confirma con tu cocina");
    await expect(owner.getByText(dinerEmail)).toHaveCount(0);
    await expect(owner.getByText("Texto privado del comensal")).toHaveCount(0);

    // Un segundo comensal con el mismo motivo suma.
    await reportAsNewDiner(browser, slug, "Contiene un alérgeno que no figura");
    await owner.reload();
    await expect(dishRow(owner)).toContainText(
      "2 personas han avisado de un posible error en este plato",
    );
  });

  test("un plato oculto por el admin se avisa al dueño, que no puede volver a mostrarlo", async ({
    browser,
  }) => {
    const { owner, url, dishId, name } = await createPublishedRestaurantWithDish(browser, DISH);
    await owner.goto(`${url}/platos`);
    await expect(owner.getByText("Plato oculto por una incidencia reportada")).toHaveCount(0);

    await setDishHiddenAsAdmin(dishId, true);
    await owner.reload();
    await expect(dishRow(owner)).toContainText("Plato oculto por una incidencia reportada");
    await expect(owner.getByRole("button", { name: /mostrar/i })).toHaveCount(0);

    // La vista previa es «la carta tal como la ven los clientes»: sin el plato oculto.
    await owner.goto(`${url}/vista-previa`);
    // Primero se espera a que la carta esté pintada: contar cero antes sería vacío.
    await expect(owner.getByRole("heading", { level: 1, name })).toBeVisible();
    await expect(owner.getByRole("heading", { name: DISH })).toHaveCount(0);
    await owner.goto(`${url}/platos`);

    await setDishHiddenAsAdmin(dishId, false);
    await owner.goto(`${url}/vista-previa`);
    await expect(owner.getByRole("heading", { name: DISH })).toBeVisible();
    await owner.goto(`${url}/platos`);
    await expect(owner.getByText("Plato oculto por una incidencia reportada")).toHaveCount(0);
  });

  test("otro dueño no ve los avisos de este restaurante", async ({ browser }) => {
    const { slug, url } = await createPublishedRestaurantWithDish(browser, DISH);
    await reportAsNewDiner(browser, slug, "Contiene un alérgeno que no figura");

    const other = await browser.newPage();
    await registerOwner(other);
    await other.goto(`${url}/platos`);
    await expect(other.getByRole("heading", { name: "Página no encontrada" })).toBeVisible();
    await expect(other.getByText(/ha avisado de un posible error/)).toHaveCount(0);
  });
});
