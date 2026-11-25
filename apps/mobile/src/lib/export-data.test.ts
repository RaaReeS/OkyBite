import { exportMyData } from "./export-data";
import { supabase } from "./supabase";

jest.mock("./supabase", () => ({ supabase: { rpc: jest.fn() } }));

const mockRpc = jest.mocked(supabase.rpc);
const NOW = new Date("2026-11-25T23:30:00Z");

beforeEach(() => {
  jest.clearAllMocks();
});

describe("exportMyData", () => {
  it("devuelve el JSON con sangría de 2 espacios y el nombre del archivo con la fecha", async () => {
    mockRpc.mockResolvedValue({ data: { account: { email: "a@b.test" } }, error: null } as never);

    const result = await exportMyData(NOW);

    expect(mockRpc).toHaveBeenCalledWith("export_my_data");
    expect(result).toEqual({
      ok: true,
      json: JSON.stringify({ account: { email: "a@b.test" } }, null, 2),
      fileName: "safebite-datos-2026-11-25.json",
    });
  });

  it("el error de límite de la base de datos es rate_limited", async () => {
    mockRpc.mockResolvedValue({ data: null, error: { code: "SB429", message: "x" } } as never);
    expect(await exportMyData(NOW)).toEqual({ ok: false, reason: "rate_limited" });
  });

  it("cualquier otro error es failed", async () => {
    mockRpc.mockResolvedValue({ data: null, error: { code: "42501", message: "x" } } as never);
    expect(await exportMyData(NOW)).toEqual({ ok: false, reason: "failed" });
  });

  it("una respuesta vacía es failed", async () => {
    mockRpc.mockResolvedValue({ data: null, error: null } as never);
    expect(await exportMyData(NOW)).toEqual({ ok: false, reason: "failed" });
  });

  it("un fallo de red es failed y no lanza", async () => {
    mockRpc.mockRejectedValue(new Error("network"));
    expect(await exportMyData(NOW)).toEqual({ ok: false, reason: "failed" });
  });
});
