import { ALLERGEN_LABELS, formatCents, isAllergen, isAllergenLevel } from "@safebite/core";
import type { Database, Json } from "@safebite/core";
import type { getMessages } from "@/i18n";

export type MenuAuditRow = Database["public"]["Tables"]["menu_audit_log"]["Row"];

type Messages = ReturnType<typeof getMessages>;

export type AuditEntryText = {
  /** Qué ha pasado, en una línea. */
  title: string;
  /** Un cambio por línea («precio: 6,00 € → 6,50 €»). Vacío salvo en las modificaciones de plato. */
  changes: string[];
};

function asRecord(value: Json | null): Record<string, Json | undefined> {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? value : {};
}

function formatValue(field: string, value: Json | undefined, t: Messages): string {
  if (value === null || value === undefined || value === "") return t.audit.noValue;
  if (field === "price_cents" && typeof value === "number") return formatCents(value);
  if (typeof value === "boolean") return value ? t.audit.yes : t.audit.no;
  return String(value);
}

function fieldLabel(field: string, t: Messages): string {
  return field in t.audit.fields ? t.audit.fields[field as keyof typeof t.audit.fields] : field;
}

function levelLabel(value: Json | undefined, t: Messages): string {
  return isAllergenLevel(value) ? t.allergens.levels[value] : t.audit.noValue;
}

/** Texto de una fila del historial para mostrarla al dueño. */
export function describeAuditEntry(row: MenuAuditRow, t: Messages): AuditEntryText {
  const oldValue = asRecord(row.old_value);
  const newValue = asRecord(row.new_value);
  const dishName = row.dish_name ?? t.audit.noValue;

  if (row.field === "allergen") {
    const allergen = isAllergen(row.allergen) ? ALLERGEN_LABELS.es[row.allergen] : t.audit.noValue;
    if (row.action === "create") {
      return {
        title: t.audit.allergenCreated(dishName, allergen, levelLabel(newValue.level, t)),
        changes: [],
      };
    }
    if (row.action === "delete") {
      return {
        title: t.audit.allergenDeleted(dishName, allergen, levelLabel(oldValue.level, t)),
        changes: [],
      };
    }
    return {
      title: t.audit.allergenChanged(
        dishName,
        allergen,
        levelLabel(oldValue.level, t),
        levelLabel(newValue.level, t),
      ),
      changes: [],
    };
  }

  if (row.action === "create") return { title: t.audit.dishCreated(dishName), changes: [] };
  if (row.action === "delete") return { title: t.audit.dishDeleted(dishName), changes: [] };
  return {
    title: t.audit.dishChanged(dishName),
    changes: Object.keys(newValue).map((field) =>
      t.audit.change(
        fieldLabel(field, t),
        formatValue(field, oldValue[field], t),
        formatValue(field, newValue[field], t),
      ),
    ),
  };
}
