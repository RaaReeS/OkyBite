import { describe, expect, it } from "vitest";
import {
  GRAVE_REPORT_REASONS,
  REPORT_DETAILS_MAX,
  REPORT_REASONS,
  REPORT_REASON_LABELS,
  isGraveReportReason,
  isReportReason,
  validateReportDetails,
} from "./reasons";

describe("REPORT_REASONS", () => {
  it("contiene exactamente los cinco motivos, sin duplicados", () => {
    expect(REPORT_REASONS).toEqual([
      "missing_allergen",
      "wrong_allergen_level",
      "dish_not_served",
      "wrong_info",
      "other",
    ]);
  });
});

describe("isReportReason", () => {
  it("acepta cada motivo válido", () => {
    for (const reason of REPORT_REASONS) expect(isReportReason(reason)).toBe(true);
  });

  it.each(["", "gluten", "Other", 42, null, undefined, {}])("rechaza %j", (value) => {
    expect(isReportReason(value)).toBe(false);
  });
});

describe("isGraveReportReason", () => {
  it("solo son graves los dos motivos de alérgenos", () => {
    expect(GRAVE_REPORT_REASONS).toEqual(["missing_allergen", "wrong_allergen_level"]);
    for (const reason of REPORT_REASONS) {
      expect(isGraveReportReason(reason)).toBe(
        reason === "missing_allergen" || reason === "wrong_allergen_level",
      );
    }
  });
});

describe("REPORT_REASON_LABELS", () => {
  it("tiene una etiqueta por motivo y evita el lenguaje de garantía", () => {
    expect(Object.keys(REPORT_REASON_LABELS).sort()).toEqual([...REPORT_REASONS].sort());
    for (const label of Object.values(REPORT_REASON_LABELS)) {
      expect(label.length).toBeGreaterThan(0);
      expect(label).not.toMatch(/garantiz/i);
      expect(label).not.toContain("100 %");
    }
  });
});

describe("validateReportDetails", () => {
  it("recorta los espacios", () => {
    expect(validateReportDetails("  hola ")).toEqual({ ok: true, value: "hola" });
  });

  it.each(["", "   ", null, undefined])("trata %j como sin texto", (raw) => {
    expect(validateReportDetails(raw)).toEqual({ ok: true, value: null });
  });

  it("acepta 500 caracteres y rechaza 501", () => {
    expect(REPORT_DETAILS_MAX).toBe(500);
    expect(validateReportDetails("a".repeat(500)).ok).toBe(true);
    expect(validateReportDetails("a".repeat(501))).toEqual({ ok: false });
  });

  it("cuenta los caracteres después de recortar", () => {
    const padded = `  ${"a".repeat(500)}  `;
    expect(validateReportDetails(padded)).toEqual({ ok: true, value: "a".repeat(500) });
  });
});
