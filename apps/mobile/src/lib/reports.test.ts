import { createMenuReport } from "./reports";
import { supabase } from "./supabase";

jest.mock("./supabase", () => ({ supabase: { rpc: jest.fn() } }));

const mockRpc = jest.mocked(supabase.rpc);
const INPUT = {
  restaurantId: "11111111-1111-4111-8111-111111111111",
  dishId: "22222222-2222-4222-8222-222222222222",
  reason: "missing_allergen" as const,
  details: "Lleva pan rallado",
};

beforeEach(() => {
  jest.clearAllMocks();
});

describe("createMenuReport", () => {
  it("llama a la función de la base de datos con los parámetros del aviso", async () => {
    mockRpc.mockResolvedValue({ data: "id", error: null } as never);

    expect(await createMenuReport(INPUT)).toEqual({ ok: true });
    expect(mockRpc).toHaveBeenCalledWith("create_menu_report", {
      p_restaurant_id: INPUT.restaurantId,
      p_dish_id: INPUT.dishId,
      p_reason: "missing_allergen",
      p_details: "Lleva pan rallado",
    });
  });

  it("un aviso de toda la carta y sin texto manda null", async () => {
    mockRpc.mockResolvedValue({ data: "id", error: null } as never);

    await createMenuReport({ ...INPUT, dishId: null, details: null });

    expect(mockRpc).toHaveBeenCalledWith(
      "create_menu_report",
      expect.objectContaining({ p_dish_id: null, p_details: null }),
    );
  });

  it.each([
    ["SB409", "duplicate"],
    ["SB429", "rate_limited"],
    ["P0002", "not_found"],
    ["42501", "failed"],
  ])("el error %s es %s", async (code, reason) => {
    mockRpc.mockResolvedValue({ data: null, error: { code, message: "x" } } as never);
    expect(await createMenuReport(INPUT)).toEqual({ ok: false, reason });
  });

  it("un fallo de red es failed y no lanza", async () => {
    mockRpc.mockRejectedValue(new Error("network"));
    expect(await createMenuReport(INPUT)).toEqual({ ok: false, reason: "failed" });
  });
});
