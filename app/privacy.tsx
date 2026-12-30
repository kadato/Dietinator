import { Pressable, ScrollView, View } from "react-native"
import { Box } from "@ui/box"
import { Text } from "@ui/text"
import { PageContainer } from "@/components/PageContainer"
import { useSafeBack } from "@/hooks/useSafeBack"
import { useTheme } from "@/hooks/useTheme"
import { borders, fonts, radii } from "@/theme"
import { Plate } from "@/components/Plate"
import { ScreenHeader } from "@/components/ScreenHeader"
import { StatusBarGuard } from "@/components/StatusBarGuard"

const SECTIONS: { heading: string; body: string }[] = [
  {
    heading: "Local-first storage (on device)",
    body: "Diary entries, goals, weight, water, saved meals, and cached foods live in SQLite on this device. There are no analytics SDKs, trackers, or ads.",
  },
  {
    heading: "No account required",
    body: 'Choose "Use without YAZIO" on the login screen to keep everything strictly local. Note that uninstalling the app or clearing browser storage deletes unbacked local data.',
  },
  {
    heading: "Optional YAZIO sync",
    body: "If you sign in with YAZIO, your tokens (and password if you enable Remember me) are stored in the OS keychain on mobile or localStorage on web (weaker than native keystore). Remember me defaults off on web. Credentials are sent only to YAZIO.",
  },
  {
    heading: "Optional AI assistant & API key",
    body: "When enabled, your API key stays on device and requests go only to the OpenAI-compatible endpoint you configure (for example OpenAI, OpenRouter, or a local Ollama server). Chat messages stay local in SQLite.",
  },
  {
    heading: "Local MCP bridge",
    body: "If you run the optional local MCP server on your computer, diary snapshots stay on loopback/local storage. YAZIO credentials are never exposed over MCP.",
  },
  {
    heading: "Exports, backups & deletion",
    body: "JSON backups and CSV exports are strictly user-initiated. CSV fields are sanitized against spreadsheet formula injection. Sign out clears YAZIO tokens; delete entries or clear app data to remove records.",
  },
]

export default function PrivacyScreen() {
  const safeBack = useSafeBack()
  const { colors } = useTheme()

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <StatusBarGuard />
      <ScrollView style={{ flex: 1 }}>
        <PageContainer variant="narrow" contentClassName="px-6 py-8">
          <ScreenHeader
            icon="shield"
            accent={colors.primary}
            title="Privacy"
            subtitle="Data-flow ledger · Updated 2026-12-29."
          />
          {SECTIONS.map((section) => (
            <Plate key={section.heading} style={{ marginTop: 12 }}>
              <View
                style={{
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
            </Plate>
          ))}
          <Box className="mt-6">
            <Plate>
              <Pressable
                onPress={safeBack}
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
            </Plate>
          </Box>
        </PageContainer>
      </ScrollView>
    </View>
  )
}
