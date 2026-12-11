import { Pressable, ScrollView, View } from "react-native"
import { useRouter } from "expo-router"
import { Box } from "@ui/box"
import { Text } from "@ui/text"
import { PageContainer } from "@/components/PageContainer"
import { useTheme } from "@/hooks/useTheme"
import { borders, fonts, radii } from "@/theme"
import { StatusBarGuard } from "@/components/StatusBarGuard"

const SECTIONS: { heading: string; body: string }[] = [
  {
    heading: "What stays on this device",
    body: "Diary entries, goals and saved foods stay on this device. Exports to JSON or CSV happen only when you tap export.",
  },
  {
    heading: "YAZIO login",
    body: "If you sign in, the app stores your YAZIO email and tokens. It also stores your password when you choose remember me. On your phone, secrets stay in the system keychain. In a browser, they stay in browser storage, which protects them less. Tokens go only to YAZIO.",
  },
  {
    heading: "Retention and deletion",
    body: "Data stays on this device. Sign out clears your sign-in tokens.",
  },
  {
    heading: "Your rights",
    body: "This tracker is for you only. To see your data, open Settings and export it. To delete data, delete entries or reinstall the app.",
  },
]

export default function PrivacyScreen() {
  const router = useRouter()
  const { colors } = useTheme()

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <StatusBarGuard />
      <ScrollView style={{ flex: 1 }}>
        <PageContainer variant="narrow" contentClassName="px-6 py-8">
          <Text
            accessibilityRole="header"
            style={{
              color: colors.text,
              fontFamily: fonts.mono,
              fontSize: 24,
              fontWeight: "700",
              textTransform: "uppercase",
              letterSpacing: 0.06,
            }}
          >
            Privacy
          </Text>
          <Text
            style={{ color: colors.textMuted, fontFamily: fonts.mono, fontSize: 13, marginTop: 8 }}
          >
            Last updated 2026-09-25.
          </Text>
          {SECTIONS.map((section) => (
            <View
              key={section.heading}
              style={{
                marginTop: 12,
                borderWidth: borders.width,
                borderColor: colors.border,
                borderRadius: radii.none,
                backgroundColor: colors.surface,
                padding: 12,
              }}
            >
              <Text
                accessibilityRole="header"
                style={{
                  color: colors.text,
                  fontFamily: fonts.mono,
                  fontSize: 14,
                  fontWeight: "700",
                  textTransform: "uppercase",
                  letterSpacing: 0.04,
                }}
              >
                {section.heading}
              </Text>
              <Text
                style={{
                  color: colors.text,
                  fontFamily: fonts.mono,
                  fontSize: 14,
                  lineHeight: 20,
                  marginTop: 8,
                }}
              >
                {section.body}
              </Text>
            </View>
          ))}
          <Box className="mt-6">
            <Pressable
              onPress={() => router.replace("/")}
              accessibilityRole="button"
              accessibilityLabel="Back to tracker"
              style={{
                borderWidth: borders.width,
                borderColor: colors.primary,
                backgroundColor: colors.primary,
                paddingVertical: 12,
                alignItems: "center",
              }}
            >
              <Text
                style={{
                  color: colors.onPrimary,
                  fontFamily: fonts.mono,
                  textTransform: "uppercase",
                  letterSpacing: 0.06,
                }}
              >
                Back to tracker
              </Text>
            </Pressable>
          </Box>
        </PageContainer>
      </ScrollView>
    </View>
  )
}
