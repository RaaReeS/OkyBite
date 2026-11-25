import { Stack } from "expo-router";
import { useState } from "react";
import { StyleSheet, Alert, Share, Text, View } from "react-native";
import { Button } from "@/components/button";
import { Notice } from "@/components/notice";
import { Screen } from "@/components/screen";
import { Card, IconBadge } from "@/components/ui";
import { getMessages } from "@/i18n";
import { exportMyData } from "@/lib/export-data";
import { clearHistory } from "@/lib/product-history";
import { deleteMyAccount, withdrawHealthConsent } from "@/lib/profile";
import { useSession } from "@/lib/session";
import { supabase } from "@/lib/supabase";
import { useHealthProfile } from "@/lib/use-health-profile";
import { makeStyles, spacing, useTheme } from "@/theme";

/** Pide confirmación con el diálogo nativo antes de una acción irreversible. */
function confirm(title: string, message: string, confirmLabel: string, onConfirm: () => void) {
  const t = getMessages();
  Alert.alert(title, message, [
    { text: t.account.cancel, style: "cancel" },
    { text: confirmLabel, style: "destructive", onPress: onConfirm },
  ]);
}

export default function AccountScreen() {
  const styles = useStyles();
  const { typography } = useTheme();
  const t = getMessages();
  const { session } = useSession();
  const { state, reload, userId } = useHealthProfile();
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState<"withdraw" | "delete" | "signout" | "export" | null>(null);

  const hasConsent = state.status === "ready" && state.profile.consentGivenAt !== null;

  async function withdraw() {
    if (userId === undefined) return;
    setBusy("withdraw");
    try {
      await withdrawHealthConsent(userId);
      setNotice({ tone: "success", text: t.account.withdrawn });
      await reload();
    } catch {
      setNotice({ tone: "error", text: t.account.error });
    } finally {
      setBusy(null);
    }
  }

  async function deleteAccount() {
    setBusy("delete");
    try {
      await deleteMyAccount(); // Al cerrarse la sesión, la app vuelve sola a la bienvenida.
      // El historial de productos solo vive en el móvil: también se borra.
      if (userId !== undefined) await clearHistory(userId).catch(() => undefined);
    } catch {
      setNotice({ tone: "error", text: t.account.error });
      setBusy(null);
    }
  }

  async function exportData() {
    setBusy("export");
    const result = await exportMyData();
    if (result.ok) {
      setNotice(null);
      // La hoja nativa de compartir permite guardarlo en Archivos o enviarlo.
      await Share.share({ title: result.fileName, message: result.json }).catch(() => undefined);
    } else {
      setNotice({
        tone: "error",
        text:
          result.reason === "rate_limited" ? t.account.exportRateLimited : t.account.exportFailed,
      });
    }
    setBusy(null);
  }

  async function signOut() {
    setBusy("signout");
    await supabase.auth.signOut();
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: t.account.title }} />
      <Card>
        <View style={styles.row}>
          <IconBadge icon="person" size={48} />
          <Text style={[typography.body, styles.flex]}>
            {t.account.signedInAs(session?.user.email ?? "")}
          </Text>
        </View>
      </Card>
      {notice ? <Notice tone={notice.tone} text={notice.text} /> : null}

      <Card>
        <View style={styles.row}>
          <IconBadge icon="shield-checkmark-outline" />
          <Text style={[typography.body, styles.flex]}>
            {hasConsent ? t.account.consentGiven : t.account.consentNotGiven}
          </Text>
        </View>
        {hasConsent ? (
          <Button
            label={t.account.withdraw}
            variant="secondary"
            loading={busy === "withdraw"}
            onPress={() =>
              confirm(
                t.account.withdrawTitle,
                t.account.withdrawMessage,
                t.account.withdrawConfirm,
                () => void withdraw(),
              )
            }
          />
        ) : null}
      </Card>

      <Card>
        <View style={styles.row}>
          <IconBadge icon="download-outline" />
          <Text style={[typography.body, styles.flex]}>{t.account.exportDescription}</Text>
        </View>
        <Button
          label={t.account.export}
          variant="secondary"
          loading={busy === "export"}
          onPress={() => void exportData()}
        />
      </Card>

      <Button
        label={t.auth.logout}
        variant="secondary"
        icon="log-out-outline"
        loading={busy === "signout"}
        onPress={() => void signOut()}
      />
      <View style={styles.spacer} />
      <Button
        label={t.account.delete}
        variant="danger"
        icon="trash-outline"
        loading={busy === "delete"}
        onPress={() =>
          confirm(
            t.account.deleteTitle,
            t.account.deleteMessage,
            t.account.deleteConfirm,
            () => void deleteAccount(),
          )
        }
      />
    </Screen>
  );
}

const useStyles = makeStyles(() =>
  StyleSheet.create({
    flex: { flex: 1 },
    row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
    spacer: { height: spacing.lg },
  }),
);
