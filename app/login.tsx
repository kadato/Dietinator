import { useEffect, useRef, useState } from "react"
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  TextInput,
  View,
} from "react-native"
import { useRouter } from "expo-router"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { Feather } from "@expo/vector-icons"
import { loginWithCredentials } from "@/services/yazio/client"
import {
  clearRememberedLogin,
  getRememberedLogin,
  saveRememberedLogin,
} from "@/services/yazio/auth-storage"
import { importFromYazio } from "@/services/yazio/sync"
import { isDemoQuery, seedDemoSession } from "@/services/demo"
import { toDateKey } from "@/utils/date"
import { useApp } from "@/context/AppContext"
import { useToast } from "@/context/ToastContext"
import { useTheme } from "@/hooks/useTheme"
import { usePressedState } from "@/hooks/usePressedState"
import { useLayout } from "@/hooks/useLayout"
import { PageContainer } from "@/components/PageContainer"
import { LoadingSpinner } from "@/components/LoadingSpinner"
import { withAlpha } from "@/utils/color"
import { fonts, borders, radii } from "@/theme"
import { Box } from "@ui/box"
import { StatusBarGuard } from "@/components/StatusBarGuard"
import { Text } from "@ui/text"
import { Input, InputField } from "@ui/input"
import { Button, ButtonSpinner, ButtonText } from "@ui/button"
import { Switch } from "@ui/switch"
import { Card } from "@ui/card"

export default function LoginScreen() {
  const router = useRouter()
  const { refreshAuth, refreshSettings } = useApp()
  const { showError, showWarning } = useToast()
  const { colors } = useTheme()
  const { isWide } = useLayout()
  const insets = useSafeAreaInsets()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [rememberMe, setRememberMe] = useState(true)
  const [passwordVisible, setPasswordVisible] = useState(false)
  const [googleHelpExpanded, setGoogleHelpExpanded] = useState(false)
  const [loading, setLoading] = useState(false)
  const [demoLoading, setDemoLoading] = useState(false)
  const [demoBoot] = useState(() => isDemoQuery())
  const [formError, setFormError] = useState<string | null>(null)
  const togglePress = usePressedState()
  const passwordRef = useRef<TextInput>(null)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      if (isDemoQuery()) {
        await seedDemoSession()
        await refreshSettings()
        await refreshAuth()
        if (!cancelled) router.replace("/(tabs)")
        return
      }
      const remembered = await getRememberedLogin()
      if (cancelled || !remembered) return
      setEmail(remembered.email)
      setPassword(remembered.password)
      setRememberMe(true)
    })()
    return () => {
      cancelled = true
    }
  }, [refreshAuth, refreshSettings, router])

  const handleLogin = async () => {
    if (loading) return
    if (!email.trim() || !password) {
      setFormError("Enter your YAZIO email and password.")
      showWarning("Enter your YAZIO email and password.", "Missing fields")
      return
    }
    setFormError(null)
    setLoading(true)
    try {
      await loginWithCredentials(email.trim(), password)
      if (rememberMe) {
        await saveRememberedLogin(email.trim(), password)
      } else {
        await clearRememberedLogin()
      }
      await importFromYazio(toDateKey())
      await refreshSettings()
      await refreshAuth()
      router.replace("/(tabs)")
    } catch (error) {
      setFormError("Check your YAZIO credentials and try again.")
      showError(error, "Check your YAZIO credentials.", "Login failed")
    } finally {
      setLoading(false)
    }
  }

  const safeBottom = insets.bottom

  // Shared `?demo=1` links land here. Show a loading state instead of the
  // flash of the login form while the app seeds the sample data.
  if (demoBoot) {
    return (
      <View
        className="flex-1 items-center justify-center gap-4 px-6"
        style={{ backgroundColor: colors.background }}
      >
        <StatusBarGuard />
        <LoadingSpinner size={32} />
        <Text
          size="sm"
          bold
          className="text-center font-mono uppercase tracking-widest"
          style={{ color: colors.textMuted, fontFamily: fonts.mono, letterSpacing: 0.06 }}
        >
          Preparing fresh demo data
        </Text>
      </View>
    )
  }

  return (
    <KeyboardAvoidingView
      className="flex-1"
      style={{ backgroundColor: colors.background }}
      behavior={
        Platform.OS === "ios" ? "padding" : Platform.OS === "android" ? "height" : undefined
      }
      keyboardVerticalOffset={0}
    >
      <StatusBarGuard />
      <ScrollView
        contentContainerStyle={{ flexGrow: 1, justifyContent: "center" }}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
      >
        <PageContainer
          variant={isWide ? "wide" : "narrow"}
          contentClassName="px-6 justify-center"
          contentStyle={[
            { paddingTop: 24, paddingBottom: safeBottom + 24 },
            isWide ? { maxWidth: 720, alignSelf: "center", width: "100%" } : undefined,
          ]}
        >
          {isWide ? (
            <Box className="mb-8 w-full max-w-[640px] flex-row items-center gap-6 self-center">
              <View
                style={{
                  width: 72,
                  height: 72,
                  borderWidth: borders.width,
                  borderColor: colors.primary,
                  backgroundColor: colors.primary,
                  alignItems: "center",
                  justifyContent: "center",
                }}
                accessibilityLabel="Dietinator app icon"
              >
                <Text
                  style={{
                    color: colors.onPrimary,
                    fontFamily: "Departure Mono",
                    fontSize: 33,
                    lineHeight: 33,
                    fontWeight: "700",
                    textAlign: "center",
                  }}
                >
                  D
                </Text>
              </View>
              <Box className="flex-1 gap-2">
                <Text
                  size="4xl"
                  bold
                  accessibilityRole="header"
                  className="uppercase tracking-widest"
                  style={{ color: colors.text, fontFamily: fonts.mono, letterSpacing: 0.06 }}
                >
                  Dietinator
                </Text>
                <View
                  style={{
                    flexDirection: "row",
                    gap: 8,
                    flexWrap: "wrap",
                    marginTop: 4,
                  }}
                >
                  {([] as { k: string; v: string }[]).map((chip) => (
                    <Box
                      key={chip.k}
                      className="flex-row items-center gap-1.5 rounded-none border px-2.5 py-1.5"
                      style={{
                        borderWidth: borders.widthThin,
                        borderColor: colors.border,
                        backgroundColor: colors.surface,
                      }}
                    >
                      <Text
                        size="2xs"
                        bold
                        style={{
                          color: colors.primary,
                          fontFamily: fonts.mono,
                          letterSpacing: 0.06,
                        }}
                      >
                        {chip.k}
                      </Text>
                      <Text size="2xs" style={{ color: colors.textMuted, fontFamily: fonts.mono }}>
                        {chip.v}
                      </Text>
                    </Box>
                  ))}
                </View>
              </Box>
            </Box>
          ) : null}
          <Box className={`${isWide ? "mx-auto w-full max-w-[440px]" : ""} mb-8 items-center`}>
            {isWide ? null : (
              <View
                style={{
                  width: 64,
                  height: 64,
                  marginBottom: 12,
                  borderWidth: borders.width,
                  borderColor: colors.primary,
                  backgroundColor: colors.primary,
                  alignItems: "center",
                  justifyContent: "center",
                }}
                accessibilityLabel="Dietinator app icon"
              >
                <Text
                  style={{
                    color: colors.onPrimary,
                    fontFamily: "Departure Mono",
                    fontSize: 26,
                    lineHeight: 26,
                    fontWeight: "700",
                    textAlign: "center",
                  }}
                >
                  D
                </Text>
              </View>
            )}
            <Text
              size={isWide ? "xl" : "3xl"}
              bold
              accessibilityRole="header"
              className={`${isWide ? "hidden" : ""} text-center uppercase tracking-widest`}
              style={{ fontFamily: fonts.mono, letterSpacing: 0.06, color: colors.text }}
            >
              {isWide ? "Sign in" : "Dietinator"}
            </Text>
            <Text
              size="xs"
              bold
              className="mt-2 hidden max-w-[340px] text-center font-mono uppercase tracking-widest"
              style={{ letterSpacing: 0.08, color: colors.textMuted }}
            >
              Track calories.
            </Text>
            {false ? (
              <Text
                size="xs"
                bold
                className="mt-2 text-center font-mono uppercase tracking-widest"
                style={{ color: colors.textMuted, letterSpacing: 0.08, fontFamily: fonts.mono }}
              >
                Sign in with YAZIO or try the demo
              </Text>
            ) : null}
          </Box>

          <Box className={isWide ? "mx-auto w-full max-w-[440px]" : ""}>
            <Card
              variant="elevated"
              className="gap-3 p-4"
              style={{
                borderWidth: borders.width,
                borderColor: colors.border,
                borderRadius: radii.none,
                backgroundColor: colors.surface,
                boxShadow: "none",
                elevation: 0,
              }}
            >
              <Text
                size="xs"
                bold
                nativeID="login-email-label"
                className="mb-1 font-mono uppercase tracking-widest"
                style={{ color: colors.textMuted, fontFamily: fonts.mono, letterSpacing: 0.06 }}
              >
                YAZIO email
              </Text>
              <Input
                size="lg"
                variant="outline"
                isDisabled={loading}
                className="rounded-none border"
                style={{
                  borderWidth: borders.width,
                  borderColor: formError && !email.trim() ? colors.primary : colors.border,
                  borderRadius: radii.none,
                }}
              >
                <InputField
                  placeholder="you@example.com"
                  accessibilityLabel="YAZIO email"
                  autoCapitalize="none"
                  keyboardType="email-address"
                  textContentType="username"
                  autoComplete="email"
                  returnKeyType="next"
                  enterKeyHint="next"
                  blurOnSubmit={false}
                  value={email}
                  onChangeText={(value) => {
                    setEmail(value)
                    if (formError) setFormError(null)
                  }}
                  onSubmitEditing={() => passwordRef.current?.focus()}
                  style={{ fontFamily: fonts.mono, fontSize: 16 }}
                />
              </Input>

              <Text
                size="xs"
                bold
                nativeID="login-password-label"
                className="mb-1 mt-4 font-mono uppercase tracking-widest"
                style={{ color: colors.textMuted, fontFamily: fonts.mono, letterSpacing: 0.06 }}
              >
                Password
              </Text>
              <Input
                size="lg"
                variant="outline"
                isDisabled={loading}
                className="rounded-none border"
                style={{
                  borderWidth: borders.width,
                  borderColor: formError && !password ? colors.primary : colors.border,
                  borderRadius: radii.none,
                }}
              >
                <InputField
                  ref={passwordRef as never}
                  placeholder="••••••••"
                  accessibilityLabel="Password"
                  secureTextEntry={!passwordVisible}
                  textContentType="password"
                  autoComplete="current-password"
                  returnKeyType="go"
                  enterKeyHint="go"
                  value={password}
                  onChangeText={(value) => {
                    setPassword(value)
                    if (formError) setFormError(null)
                  }}
                  onSubmitEditing={handleLogin}
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={{ fontFamily: fonts.mono, fontSize: 16 }}
                />
                <Pressable
                  onPress={() => setPasswordVisible((visible) => !visible)}
                  onPressIn={togglePress.onPressIn}
                  onPressOut={togglePress.onPressOut}
                  accessibilityRole="button"
                  accessibilityLabel={passwordVisible ? "Hide password" : "Show password"}
                  accessibilityState={{ selected: passwordVisible }}
                  hitSlop={8}
                  className="mr-1.5 h-8 w-8 items-center justify-center rounded-none border"
                  style={[
                    {
                      borderWidth: borders.width,
                      borderColor: passwordVisible ? colors.primary : colors.border,
                      backgroundColor: passwordVisible
                        ? withAlpha(colors.primary, 0.14)
                        : "transparent",
                      opacity: togglePress.pressed ? 0.7 : 1,
                    },
                  ]}
                >
                  <Feather
                    name={passwordVisible ? "eye-off" : "eye"}
                    size={16}
                    color={passwordVisible ? colors.primary : colors.textMuted}
                  />
                </Pressable>
              </Input>

              {formError ? (
                <Text
                  size="sm"
                  accessibilityRole="alert"
                  accessibilityLiveRegion="polite"
                  nativeID="login-form-error"
                  style={{ color: colors.primary, fontFamily: fonts.mono, marginTop: 8 }}
                >
                  {formError}
                </Text>
              ) : null}

              <Box className="flex-row items-center justify-between">
                <Text
                  size="sm"
                  bold
                  className="font-mono uppercase tracking-widest"
                  style={{ color: colors.text, fontFamily: fonts.mono, letterSpacing: 0.04 }}
                >
                  Remember me
                </Text>
                <Switch
                  value={rememberMe}
                  onValueChange={setRememberMe}
                  isDisabled={loading || demoLoading}
                  accessibilityLabel="Remember me"
                />
              </Box>

              <Button
                size="lg"
                onPress={handleLogin}
                isDisabled={loading || demoLoading}
                className="mt-1 rounded-none border"
                style={{
                  borderWidth: borders.width,
                  borderColor: colors.primary,
                  borderRadius: radii.none,
                  backgroundColor: colors.primary,
                }}
              >
                {loading ? (
                  <ButtonSpinner color={colors.onPrimary} />
                ) : (
                  <ButtonText
                    style={{
                      fontFamily: fonts.mono,
                      textTransform: "uppercase",
                      letterSpacing: 0.06,
                      color: colors.onPrimary,
                    }}
                  >
                    Sign in
                  </ButtonText>
                )}
              </Button>

              <Box className="mt-3 items-center gap-1">
                <Text
                  size="xs"
                  bold
                  className="font-mono uppercase tracking-widest"
                  style={{ color: colors.text, fontFamily: fonts.mono, letterSpacing: 0.06 }}
                >
                  No YAZIO account?
                </Text>
                <Text
                  size="xs"
                  className="px-2 text-center font-mono"
                  style={{ color: colors.textMuted, fontFamily: fonts.mono }}
                >
                  Explore sample meals, weight, and water. No login needed. The demo resets daily.
                </Text>
              </Box>

              <Button
                size="lg"
                variant="outline"
                action="secondary"
                isDisabled={loading || demoLoading}
                className="rounded-none border"
                style={{
                  borderWidth: borders.width,
                  borderColor: colors.border,
                  borderRadius: radii.none,
                  backgroundColor: colors.surface,
                }}
                onPress={async () => {
                  setDemoLoading(true)
                  try {
                    await seedDemoSession()
                    await refreshSettings()
                    await refreshAuth()
                    router.replace("/(tabs)")
                  } catch (error) {
                    showError(error, "Could not start the demo.")
                  } finally {
                    setDemoLoading(false)
                  }
                }}
              >
                {demoLoading ? (
                  <ButtonSpinner color={colors.primary} />
                ) : (
                  <ButtonText
                    style={{
                      fontFamily: fonts.mono,
                      textTransform: "uppercase",
                      letterSpacing: 0.06,
                    }}
                  >
                    Try the demo
                  </ButtonText>
                )}
              </Button>
            </Card>

            <Card
              variant="elevated"
              className="mt-4 p-0"
              style={{
                borderWidth: borders.width,
                borderColor: colors.border,
                borderRadius: radii.none,
                backgroundColor: colors.surface,
                boxShadow: "none",
                elevation: 0,
              }}
            >
              <Pressable
                className="flex-row items-center justify-between gap-2 p-4 active:opacity-80"
                onPress={() => setGoogleHelpExpanded((expanded) => !expanded)}
                accessibilityRole="button"
                accessibilityState={{ expanded: googleHelpExpanded }}
                accessibilityLabel="Registered with Google? Show instructions"
              >
                <Box className="flex-1 flex-row items-start gap-2">
                  <Feather
                    name="help-circle"
                    size={18}
                    color={colors.textMuted}
                    style={{ flexShrink: 0, marginTop: 1 }}
                  />
                  <Text
                    size="sm"
                    bold
                    className="flex-1 font-mono uppercase tracking-widest"
                    style={{ color: colors.text, fontFamily: fonts.mono, letterSpacing: 0.04 }}
                  >
                    Registered with Google?
                  </Text>
                </Box>
                <Feather
                  name={googleHelpExpanded ? "chevron-up" : "chevron-down"}
                  size={18}
                  color={colors.textMuted}
                  style={{ flexShrink: 0 }}
                />
              </Pressable>
              {googleHelpExpanded ? (
                <Text
                  size="sm"
                  className="mt-1 px-4 pb-4 leading-5"
                  style={{ color: colors.textMuted, fontFamily: fonts.mono }}
                >
                  In YAZIO app: sign out &gt; email login &gt; Forgot password.
                </Text>
              ) : null}
            </Card>

            <Text
              size="xs"
              className="mt-4 px-2 text-center font-mono uppercase tracking-widest"
              style={{ color: colors.textMuted, fontFamily: fonts.mono, letterSpacing: 0.06 }}
            >
              Unofficial API. Personal use only. Stored on device.
            </Text>
            <Pressable
              onPress={() => router.push("/privacy")}
              accessibilityRole="link"
              accessibilityLabel="Read the privacy policy"
              className="mt-2 items-center"
            >
              <Text
                size="xs"
                className="font-mono uppercase tracking-widest underline"
                style={{ color: colors.primary, fontFamily: fonts.mono, letterSpacing: 0.06 }}
              >
                Privacy policy
              </Text>
            </Pressable>
          </Box>
        </PageContainer>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}
