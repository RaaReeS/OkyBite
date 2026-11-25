import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { renderRouter } from "expo-router/testing-library";
import { Share } from "react-native";
import * as exportData from "@/lib/export-data";
import * as profile from "@/lib/profile";
import { fakeSession, mockAuth, resetSupabaseMock } from "@/test-utils/supabase-mock";

jest.mock(
  "@/lib/supabase",
  () =>
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require("@/test-utils/supabase-mock").supabaseModule,
);

jest.mock("@/lib/profile", () => ({
  getHealthProfile: jest.fn(),
  withdrawHealthConsent: jest.fn(async () => undefined),
  deleteMyAccount: jest.fn(async () => undefined),
}));

jest.mock("@/lib/export-data", () => ({ exportMyData: jest.fn() }));

const mockExport = jest.mocked(exportData.exportMyData);

async function renderAccount() {
  mockAuth.getSession.mockResolvedValue({ data: { session: fakeSession() }, error: null });
  await renderRouter("./src/app", { initialUrl: "/cuenta" });
}

async function pressDownload() {
  await fireEvent.press(await screen.findByRole("button", { name: "Descargar mis datos" }));
}

beforeEach(() => {
  resetSupabaseMock();
  jest.clearAllMocks();
  jest.mocked(profile.getHealthProfile).mockResolvedValue({ consentGivenAt: null, allergens: [] });
});

describe("Mi cuenta: descargar mis datos", () => {
  it("avisa de que el archivo contiene datos de salud", async () => {
    await renderAccount();
    expect(await screen.findByText(/Este archivo contiene tus datos de salud/)).toBeTruthy();
  });

  it("comparte el JSON con la hoja nativa de compartir", async () => {
    mockExport.mockResolvedValue({ ok: true, json: '{"a":1}', fileName: "safebite-datos-x.json" });
    const share = jest
      .spyOn(Share, "share")
      .mockResolvedValue({ action: "dismissedAction", activityType: undefined });
    await renderAccount();

    await pressDownload();

    await waitFor(() =>
      expect(share).toHaveBeenCalledWith({ title: "safebite-datos-x.json", message: '{"a":1}' }),
    );
  });

  it("si se ha llegado al límite, lo explica y no comparte nada", async () => {
    mockExport.mockResolvedValue({ ok: false, reason: "rate_limited" });
    const share = jest
      .spyOn(Share, "share")
      .mockResolvedValue({ action: "dismissedAction", activityType: undefined });
    await renderAccount();

    await pressDownload();

    expect(await screen.findByText(/Has descargado tus datos demasiadas veces/)).toBeTruthy();
    expect(share).not.toHaveBeenCalled();
  });

  it("si falla, muestra un error", async () => {
    mockExport.mockResolvedValue({ ok: false, reason: "failed" });
    await renderAccount();

    await pressDownload();

    expect(await screen.findByText(/No hemos podido preparar tus datos/)).toBeTruthy();
  });
});
