import { ALLERGENS } from "@safebite/core";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { renderRouter } from "expo-router/testing-library";
import * as menu from "@/lib/menu";
import type { Menu } from "@/lib/menu";
import * as profile from "@/lib/profile";
import * as reports from "@/lib/reports";
import { fakeSession, mockAuth, resetSupabaseMock } from "@/test-utils/supabase-mock";

jest.mock(
  "@/lib/supabase",
  () =>
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require("@/test-utils/supabase-mock").supabaseModule,
);
jest.mock("@/lib/menu", () => ({ getMenu: jest.fn() }));
jest.mock("@/lib/profile", () => ({ getHealthProfile: jest.fn() }));
jest.mock("@/lib/reports", () => ({ createMenuReport: jest.fn() }));
jest.mock("@/lib/location", () => ({
  getCurrentCoordinates: jest.fn(),
  getCoordinatesIfAllowed: jest.fn(async () => null),
}));
jest.mock("@/lib/restaurants", () => ({
  listPublishedRestaurants: jest.fn(async () => []),
  searchRestaurantsByCity: jest.fn(),
  listRestaurantsWithLocation: jest.fn(),
}));

const mockMenu = jest.mocked(menu);
const mockReports = jest.mocked(reports);

const RESTAURANT_ID = "11111111-1111-4111-8111-111111111111";
const DISH_ID = "22222222-2222-4222-8222-222222222222";
const URL = `/avisar-error?restaurantId=${RESTAURANT_ID}&dishId=${DISH_ID}&dishName=Pan%20con%20tomate`;

const MENU: Menu = {
  restaurant: {
    id: RESTAURANT_ID,
    name: "La Huerta Demo",
    slug: "la-huerta-demo",
    city: "Madrid",
    address: null,
    phone: null,
  },
  dishes: [
    {
      id: DISH_ID,
      name: "Pan con tomate",
      description: null,
      price_cents: 450,
      category: "Entrantes",
      ingredients: null,
      sort_order: 1,
      allergens: ALLERGENS.map((allergen) => ({ allergen, level: "free_from" as const })),
    },
  ],
};

async function render(initialUrl: string) {
  mockAuth.getSession.mockResolvedValue({ data: { session: fakeSession() }, error: null });
  await renderRouter("./src/app", { initialUrl });
}

async function press(label: string) {
  await fireEvent.press(await screen.findByRole("button", { name: label }));
}

beforeEach(() => {
  resetSupabaseMock();
  jest.clearAllMocks();
  jest.mocked(profile.getHealthProfile).mockResolvedValue({ consentGivenAt: null, allergens: [] });
  mockMenu.getMenu.mockResolvedValue(MENU);
});

describe("avisar de un error", () => {
  it("pide el motivo y avisa de que no hay que escribir datos de salud", async () => {
    await render(URL);
    expect(await screen.findByText("Avisar de un error en Pan con tomate")).toBeTruthy();
    expect(screen.getByText(/No incluyas datos de salud/)).toBeTruthy();

    await press("Enviar aviso");

    expect(await screen.findByText("Elige un motivo.")).toBeTruthy();
    expect(mockReports.createMenuReport).not.toHaveBeenCalled();
  });

  it("envía el motivo y el texto recortado, y confirma", async () => {
    mockReports.createMenuReport.mockResolvedValue({ ok: true });
    await render(URL);

    await fireEvent.press(
      await screen.findByRole("radio", { name: "Contiene un alérgeno que no figura" }),
    );
    await fireEvent.changeText(
      screen.getByLabelText("Cuéntanos más (opcional)"),
      "  Lleva frutos secos  ",
    );
    await press("Enviar aviso");

    await waitFor(() =>
      expect(mockReports.createMenuReport).toHaveBeenCalledWith({
        restaurantId: RESTAURANT_ID,
        dishId: DISH_ID,
        reason: "missing_allergen",
        details: "Lleva frutos secos",
      }),
    );
    expect(
      await screen.findByText("Gracias. Hemos recibido tu aviso y lo revisaremos."),
    ).toBeTruthy();
  });

  it.each([
    ["duplicate", "Ya avisaste de este plato. Lo estamos revisando."],
    ["rate_limited", "Has enviado demasiados avisos hoy. Inténtalo de nuevo mañana."],
    ["not_found", "Esta carta ya no está disponible."],
    ["failed", "No se ha podido completar la acción. Inténtalo de nuevo."],
  ] as const)("si falla con %s, lo explica", async (reason, text) => {
    mockReports.createMenuReport.mockResolvedValue({ ok: false, reason });
    await render(URL);

    await fireEvent.press(await screen.findByRole("radio", { name: "Otro motivo" }));
    await press("Enviar aviso");

    expect(await screen.findByText(text)).toBeTruthy();
  });

  it("las opciones tienen una zona táctil de al menos 44 pt", async () => {
    await render(URL);
    const radio = await screen.findByRole("radio", { name: "Otro motivo" });
    expect(radio).toHaveStyle({ minHeight: 44 });
  });

  it("sin plato, el aviso es de toda la carta", async () => {
    mockReports.createMenuReport.mockResolvedValue({ ok: true });
    await render(`/avisar-error?restaurantId=${RESTAURANT_ID}`);
    expect(await screen.findByText("Avisar de un error en la carta")).toBeTruthy();

    await fireEvent.press(await screen.findByRole("radio", { name: "Otro motivo" }));
    await press("Enviar aviso");

    await waitFor(() =>
      expect(mockReports.createMenuReport).toHaveBeenCalledWith({
        restaurantId: RESTAURANT_ID,
        dishId: null,
        reason: "other",
        details: null,
      }),
    );
  });
});

describe("desde la carta del restaurante", () => {
  it("cada plato tiene su botón para avisar de un error", async () => {
    await render("/restaurante/la-huerta-demo");
    await screen.findByRole("header", { name: "La Huerta Demo" });

    await press("Avisar de un error en Pan con tomate");

    expect(await screen.findByText(/No incluyas datos de salud/)).toBeTruthy();
  });

  it("y la carta entera tiene el suyo", async () => {
    await render("/restaurante/la-huerta-demo");
    await screen.findByRole("header", { name: "La Huerta Demo" });

    await press("Avisar de un error en la carta");

    expect(await screen.findByText(/No incluyas datos de salud/)).toBeTruthy();
  });
});
