import {
  REPORT_DETAILS_MAX,
  REPORT_REASONS,
  REPORT_REASON_LABELS,
  validateReportDetails,
  type ReportReason,
} from "@safebite/core";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, Pressable, Text, View } from "react-native";
import { Button } from "@/components/button";
import { Notice } from "@/components/notice";
import { Screen } from "@/components/screen";
import { TextField } from "@/components/text-field";
import { Card } from "@/components/ui";
import { getMessages } from "@/i18n";
import { tapFeedback } from "@/lib/haptics";
import { createMenuReport } from "@/lib/reports";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/theme";

/**
 * «Avisar de un error» en un plato (o en toda la carta, sin dishId). El aviso no
 * lleva el perfil de alergias de quien lo envía y el texto libre solo lo ve el
 * equipo de SafeBite.
 */
export default function ReportErrorScreen() {
  const styles = useStyles();
  const { colors, typography } = useTheme();
  const t = getMessages();
  const router = useRouter();
  const { restaurantId, dishId, dishName } = useLocalSearchParams<{
    restaurantId?: string;
    dishId?: string;
    dishName?: string;
  }>();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState("");
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [reasonError, setReasonError] = useState<string | undefined>();

  const title = dishName ? t.report.forDish(dishName) : t.report.forMenu;

  async function submit() {
    setNotice(null);
    if (reason === null) {
      setReasonError(t.report.reasonRequired);
      return;
    }
    setReasonError(undefined);
    const parsed = validateReportDetails(details);
    if (!parsed.ok || restaurantId === undefined) {
      setNotice(t.report.failed);
      return;
    }
    setLoading(true);
    const result = await createMenuReport({
      restaurantId,
      dishId: dishId ?? null,
      reason,
      details: parsed.value,
    });
    setLoading(false);
    if (result.ok) {
      setDone(true);
      return;
    }
    const messages = {
      duplicate: t.report.duplicate,
      rate_limited: t.report.rateLimited,
      not_found: t.report.notFound,
      failed: t.report.failed,
    };
    setNotice(messages[result.reason]);
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: t.report.title }} />
      <Text style={typography.title} accessibilityRole="header">
        {title}
      </Text>

      {done ? (
        <>
          <Notice tone="success" text={t.report.thanks} />
          <Button label={t.report.back} variant="secondary" onPress={() => router.back()} />
        </>
      ) : (
        <>
          <Card>
            <Text style={typography.heading}>{t.report.reasonLegend}</Text>
            {REPORT_REASONS.map((option) => {
              const selected = reason === option;
              return (
                <Pressable
                  key={option}
                  accessibilityRole="radio"
                  accessibilityLabel={REPORT_REASON_LABELS[option]}
                  accessibilityState={{ checked: selected }}
                  onPress={() => {
                    tapFeedback();
                    setReason(option);
                    setReasonError(undefined);
                  }}
                  style={styles.option}
                >
                  <View style={[styles.radio, selected ? styles.radioOn : null]}>
                    {selected ? (
                      <View style={[styles.radioDot, { backgroundColor: colors.primary }]} />
                    ) : null}
                  </View>
                  <Text style={[typography.body, styles.optionText]}>
                    {REPORT_REASON_LABELS[option]}
                  </Text>
                </Pressable>
              );
            })}
            {reasonError ? (
              <Text style={styles.error} accessibilityLiveRegion="polite">
                {reasonError}
              </Text>
            ) : null}
          </Card>

          <TextField
            label={t.report.detailsLabel}
            hint={t.report.detailsHint}
            value={details}
            onChangeText={setDetails}
            multiline
            maxLength={REPORT_DETAILS_MAX}
            style={styles.details}
          />
          {notice ? <Notice tone="error" text={notice} /> : null}
          <Button label={t.report.send} loading={loading} onPress={() => void submit()} />
        </>
      )}
    </Screen>
  );
}

const useStyles = makeStyles(({ colors }) =>
  StyleSheet.create({
    option: {
      minHeight: 44,
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.md,
      paddingVertical: spacing.sm,
    },
    optionText: { flex: 1 },
    radio: {
      width: 22,
      height: 22,
      borderRadius: radius.full,
      borderWidth: 2,
      borderColor: colors.inputBorder,
      alignItems: "center",
      justifyContent: "center",
    },
    radioOn: { borderColor: colors.primary },
    radioDot: { width: 10, height: 10, borderRadius: radius.full },
    error: { fontFamily: fonts.semibold, fontSize: 14, color: colors.errorText },
    details: { minHeight: 96, textAlignVertical: "top" },
  }),
);
