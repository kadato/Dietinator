import { useState, useEffect, useCallback, useRef } from "react"
import {
  AccessibilityInfo,
  Animated,
  View,
  Text,
  StyleSheet,
  Pressable,
  ActivityIndicator,
  FlatList,
  Linking,
  Platform,
} from "react-native"
import { useToast } from "@/context/ToastContext"
import { CameraView, useCameraPermissions } from "expo-camera"
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router"
import { Feather, MaterialCommunityIcons } from "@expo/vector-icons"
import type { MealType, SearchFoodResult } from "@/types"
import { lookupFoodByBarcode } from "@/services/yazio/foods"
import { FoodListItem } from "@/components/FoodListItem"
import { PageContainer } from "@/components/PageContainer"
import { ModalContainer } from "@/components/ModalContainer"
import { Fab } from "@/components/Fab"
import { FabCluster } from "@/components/FabCluster"
import { useApp } from "@/context/AppContext"
import { toDateKey } from "@/utils/date"
import { normalizeBarcode } from "@/utils/barcode"
import { routeParam } from "@/utils/route"
import { useTheme } from "@/hooks/useTheme"
import { useThemedStyles } from "@/hooks/useThemedStyles"
import { useKeyboardHeight } from "@/hooks/useKeyboardVisible"
import { useReduceMotion } from "@/hooks/useReduceMotion"
import { useSafeBack } from "@/hooks/useSafeBack"
import { useEscapeToClose } from "@/hooks/useEscapeToClose"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { confirmAction } from "@/utils/confirm"
import { spacing, fonts, type ColorPalette, borders, radii, plateShadow } from "@/theme"
import { Plate } from "@/components/Plate"
import { IconWell } from "@/components/IconWell"
import { setPendingMealFood } from "@/services/meal-scan-pending"
import { Box } from "@ui/box"
import { Input, InputField } from "@ui/input"
import { Button, ButtonText } from "@ui/button"

const MANUAL_SCAN_ON_WEB = Platform.OS === "web"
const FRAME_SIZE = 260

const cameraStyles = StyleSheet.create({
  viewfinder: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    alignItems: "center",
    justifyContent: "center",
    pointerEvents: "none",
  },
  frame: {
    width: FRAME_SIZE,
    height: FRAME_SIZE,
    borderRadius: radii.none,
    overflow: "hidden",
    borderWidth: borders.width,
    borderColor: "rgba(255,255,255,0.9)",
  },
  corner: {
    position: "absolute",
    width: 46,
    height: 46,
    borderColor: "rgba(255,255,255,0.9)",
  },
  cornerTL: { top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 0 },
  cornerTR: { top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 0 },
  cornerBL: {
    bottom: 0,
    left: 0,
    borderBottomWidth: 4,
    borderLeftWidth: 4,
    borderBottomLeftRadius: 0,
  },
  cornerBR: {
    bottom: 0,
    right: 0,
    borderBottomWidth: 4,
    borderRightWidth: 4,
    borderBottomRightRadius: 0,
  },
  scanLine: {
    position: "absolute",
    top: 0,
    left: 12,
    right: 12,
    height: 2,
    borderRadius: radii.none,
    opacity: 0.8,
    pointerEvents: "none",
  },
  frameHint: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 16,
    backgroundColor: "rgba(0,0,0,0.55)",
    borderRadius: radii.none,
    borderWidth: borders.width,
    borderColor: "rgba(255,255,255,0.25)",
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  frameHintText: {
    color: "#ffffff",
    fontSize: 11,
    fontWeight: "700",
    fontFamily: fonts.mono,
    textTransform: "uppercase",
    letterSpacing: 0.06,
  },
})

function ScanLine({ color = "rgba(255,255,255,0.85)" }: { color?: string }) {
  const [progress] = useState(() => new Animated.Value(0))
  const reduceMotion = useReduceMotion()

  useEffect(() => {
    if (reduceMotion) {
      // A looping sweep is decorative. Park it mid-frame instead.
      progress.setValue(0.5)
      return
    }
    const useNativeDriver = Platform.OS !== "web"
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(progress, {
          toValue: 1,
          duration: 2200,
          useNativeDriver,
        }),
        Animated.timing(progress, {
          toValue: 0,
          duration: 2200,
          useNativeDriver,
        }),
      ]),
    )
    loop.start()
    return () => loop.stop()
  }, [progress, reduceMotion])

  const translateY = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, FRAME_SIZE],
  })

  return (
    <Animated.View
      style={[
        cameraStyles.scanLine,
        {
          backgroundColor: color,
          transform: [{ translateY }],
        },
      ]}
    />
  )
}

function Viewfinder() {
  const { colors } = useTheme()
  return (
    <View style={cameraStyles.viewfinder}>
      <View style={cameraStyles.frame}>
        <View style={[cameraStyles.corner, cameraStyles.cornerTL]} />
        <View style={[cameraStyles.corner, cameraStyles.cornerTR]} />
        <View style={[cameraStyles.corner, cameraStyles.cornerBL]} />
        <View style={[cameraStyles.corner, cameraStyles.cornerBR]} />
        <ScanLine color={colors.primary} />
      </View>
      <View style={cameraStyles.frameHint}>
        <MaterialCommunityIcons name="barcode-scan" size={14} color="#ffffff" />
        <Text style={cameraStyles.frameHintText}>Align barcode in frame</Text>
      </View>
    </View>
  )
}

function BarcodeMatchesList({
  results,
  lastBarcode,
  onPick,
  onRescan,
}: {
  results: SearchFoodResult[]
  lastBarcode: string
  onPick: (food: SearchFoodResult) => void
  onRescan: () => void
}) {
  const { colors } = useTheme()
  const styles = useThemedStyles(createStyles)
  return (
    <FlatList
      style={styles.list}
      data={results}
      keyExtractor={(item) => item.product_id}
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={
        <View style={styles.matchesHeader}>
          <View style={styles.matchesTitleWrap}>
            <IconWell icon="tag" accent={colors.primary} size={32} tone="tint" plated />
            <Text style={styles.pickerTitle}>
              {results.length} matches for {lastBarcode}
            </Text>
          </View>
          <Pressable
            style={styles.scanAgainBtn}
            onPress={onRescan}
            accessibilityRole="button"
            accessibilityLabel="Scan another barcode"
          >
            <MaterialCommunityIcons name="barcode-scan" size={14} color={colors.onPrimary} />
            <Text style={styles.scanAgainText}>Scan another</Text>
          </Pressable>
        </View>
      }
      contentContainerClassName="pb-28"
      renderItem={({ item }) => <FoodListItem food={item} onPress={() => onPick(item)} />}
    />
  )
}

export default function ScanScreen() {
  const router = useRouter()
  const routeParams = useLocalSearchParams<{ meal?: string; date?: string; from?: string }>()
  const mealType = (routeParam(routeParams.meal) ?? "lunch") as MealType
  const dateKey = routeParam(routeParams.date) ?? toDateKey()
  const fromMealBuilder = routeParam(routeParams.from) === "meal-builder"
  const { setYazioAvailable } = useApp()
  const { showError } = useToast()
  const { colors } = useTheme()
  const styles = useThemedStyles(createStyles)
  const insets = useSafeAreaInsets()
  const [permission, requestPermission] = useCameraPermissions()
  const [scanned, setScanned] = useState(false)
  const [loading, setLoading] = useState(false)
  const [results, setResults] = useState<SearchFoodResult[]>([])
  const [lastBarcode, setLastBarcode] = useState("")
  const [manualBarcode, setManualBarcode] = useState("")
  const [notFound, setNotFound] = useState(false)
  const [torchOn, setTorchOn] = useState(false)
  const [mountError, setMountError] = useState(false)
  const [cameraKey, setCameraKey] = useState(0)
  // Mobile-web virtual keyboard covers the fixed lookup keys. Track it like
  // the food search does so the barcode field and lookup stay visible.
  const { keyboardHeight } = useKeyboardHeight({ enabled: MANUAL_SCAN_ON_WEB })

  // Do not auto-prompt for camera permission on mount: show the priming screen
  // first so Android users do not burn one of their two OS prompts unexpectedly.

  const scanningRef = useRef(false)
  const lookupTokenRef = useRef(0)

  const resetForNextScan = () => {
    lookupTokenRef.current += 1
    scanningRef.current = false
    setResults([])
    setScanned(false)
    setLastBarcode("")
    setNotFound(false)
    setManualBarcode("")
    setTorchOn(false)
    setMountError(false)
  }

  // This screen stays mounted under add-food. Returning (save or back) used to
  // leave `scanned` true with no results on screen, so the camera was live but
  // ignored every barcode until the user found "Scan again". Re-arm on focus.
  // A results list that is already on screen keeps rendering, and only the scan
  // gate resets.
  useFocusEffect(
    useCallback(() => {
      scanningRef.current = false
      setScanned(false)
      return () => {
        lookupTokenRef.current += 1
      }
    }, []),
  )

  const lookupBarcode = async (barcode: string) => {
    const token = ++lookupTokenRef.current
    scanningRef.current = true
    setLoading(true)
    setLastBarcode(barcode)
    setResults([])
    setNotFound(false)
    // Scan states are visual-only overlays otherwise; screen readers get
    // the same timeline spoken.
    AccessibilityInfo.announceForAccessibility(`Looking up barcode ${barcode}`)
    try {
      const { match, results: remote } = await lookupFoodByBarcode(barcode)
      if (token !== lookupTokenRef.current) return
      if (match) {
        openFood(match)
        return
      }
      setYazioAvailable(true)
      if (remote.length === 0) {
        AccessibilityInfo.announceForAccessibility(`No match for barcode ${barcode}`)
        setNotFound(true)
        scanningRef.current = false
        setScanned(false)
      } else if (remote.length === 1) {
        openFood(remote[0])
      } else {
        AccessibilityInfo.announceForAccessibility(`${remote.length} matches found`)
        setResults(remote)
      }
    } catch (error) {
      if (token !== lookupTokenRef.current) return
      setYazioAvailable(false)
      showError(error, "Could not reach YAZIO. Try again later.", "Lookup failed")
      scanningRef.current = false
      setScanned(false)
    } finally {
      if (token === lookupTokenRef.current) setLoading(false)
    }
  }

  const handleManualLookup = () => {
    const barcode = normalizeBarcode(manualBarcode)
    if (!barcode) return
    lookupBarcode(barcode)
  }

  const confirmNotFound = () => {
    if (fromMealBuilder) {
      resetForNextScan()
      router.back()
      return
    }
    confirmAction({
      title: "Not found",
      message: "No match for this barcode. Search manually?",
      confirmLabel: "Search",
      onConfirm: () =>
        router.replace({
          pathname: "/log-meal",
          params: { meal: mealType, date: dateKey },
        }),
      onCancel: resetForNextScan,
    })
  }

  const openFood = (food: SearchFoodResult) => {
    if (fromMealBuilder) {
      setPendingMealFood(food)
      router.back()
      return
    }
    router.push({
      pathname: "/add-food",
      params: {
        meal: mealType,
        date: dateKey,
        productId: food.product_id,
      },
    })
  }

  const close = useSafeBack()
  useEscapeToClose(true, close)

  if (MANUAL_SCAN_ON_WEB) {
    return (
      <View style={styles.container}>
        <ModalContainer maxWidth={640}>
          <Box
            className="flex-1 items-center justify-center px-6"
            style={[
              styles.webScanContent,
              keyboardHeight > 0
                ? {
                    justifyContent: "flex-start",
                    paddingTop: spacing.lg,
                    paddingBottom: keyboardHeight + 16,
                  }
                : undefined,
            ]}
          >
            <Plate style={{ marginBottom: 20 }}>
              <Box
                className="h-20 w-20 items-center justify-center rounded-none border"
                style={{
                  backgroundColor: colors.surfaceAlt,
                  borderWidth: borders.width,
                  borderColor: colors.border,
                  borderRadius: radii.none,
                }}
              >
                <MaterialCommunityIcons name="barcode-scan" size={36} color={colors.primary} />
              </Box>
            </Plate>
            <Text style={styles.webScanTitle}>Barcode Lookup</Text>
            <Text style={styles.webScanHint}>Enter EAN-13 / UPC to search.</Text>
            <View style={{ width: "100%", maxWidth: 440 }}>
              <Input
                size="lg"
                variant="outline"
                className="mb-4 rounded-none border"
                style={{
                  backgroundColor: colors.surface,
                  borderWidth: borders.width,
                  borderColor: colors.border,
                  borderRadius: radii.none,
                }}
              >
                <InputField
                  placeholder="4000539012345"
                  keyboardType="number-pad"
                  value={manualBarcode}
                  onChangeText={(value) => {
                    setManualBarcode(value)
                    setNotFound(false)
                  }}
                  autoCorrect={false}
                  onSubmitEditing={handleManualLookup}
                  returnKeyType="search"
                  accessibilityLabel="Barcode number"
                  style={{ fontFamily: fonts.mono, fontSize: 16 }}
                />
              </Input>
            </View>

            {notFound ? (
              <Box className="mt-6 items-center">
                <IconWell
                  icon="alert-circle"
                  accent={colors.warning}
                  size={48}
                  tone="tint"
                  plated
                />
                <Text style={styles.notFoundText}>No match for {lastBarcode}.</Text>
                <Button
                  size="md"
                  plated
                  variant="outline"
                  action="secondary"
                  className="mt-3 rounded-none border"
                  style={{
                    minHeight: 44,
                    borderWidth: borders.width,
                    borderColor: colors.border,
                    borderRadius: radii.none,
                  }}
                  onPress={confirmNotFound}
                >
                  <ButtonText
                    style={{
                      fontFamily: fonts.mono,
                      textTransform: "uppercase",
                      letterSpacing: 0.04,
                    }}
                  >
                    Search foods
                  </ButtonText>
                </Button>
                <Button
                  size="md"
                  plated
                  variant="outline"
                  action="secondary"
                  className="mt-2 rounded-none border"
                  style={{
                    minHeight: 44,
                    borderWidth: borders.width,
                    borderColor: colors.primary,
                    borderRadius: radii.none,
                  }}
                  onPress={() =>
                    router.push({
                      pathname: "/manual-entry",
                      params: { meal: mealType, date: dateKey },
                    })
                  }
                >
                  <ButtonText
                    style={{
                      fontFamily: fonts.mono,
                      textTransform: "uppercase",
                      letterSpacing: 0.04,
                      color: colors.primaryStrong,
                    }}
                  >
                    Add manually
                  </ButtonText>
                </Button>
              </Box>
            ) : null}

            {results.length > 0 ? (
              <BarcodeMatchesList
                results={results}
                lastBarcode={lastBarcode}
                onPick={openFood}
                onRescan={resetForNextScan}
              />
            ) : null}

            {loading ? (
              <Box className="mt-6 flex-row items-center justify-center gap-2">
                <ActivityIndicator color={colors.primary} />
                <Text style={styles.overlayText}>Looking up {lastBarcode}…</Text>
              </Box>
            ) : null}
          </Box>
        </ModalContainer>

        <FabCluster
          bottomOffset={keyboardHeight > 0 ? keyboardHeight + 8 : insets.bottom + 20}
          left={
            <Fab icon="arrow-left" tone="surface" onPress={close} accessibilityLabel="Go back" />
          }
          right={
            <Fab
              icon="check"
              tone="primary"
              onPress={handleManualLookup}
              disabled={loading || !manualBarcode.trim()}
              accessibilityLabel="Look up barcode"
            />
          }
        />
      </View>
    )
  }

  if (!permission) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.primary} />
      </View>
    )
  }

  if (!permission.granted) {
    return (
      <View style={styles.center}>
        <PageContainer variant="narrow" contentStyle={styles.centerContent}>
          <Plate>
            <Box
              className="h-20 w-20 items-center justify-center rounded-none border"
              style={{
                backgroundColor: colors.surface,
                borderWidth: borders.width,
                borderColor: colors.border,
                borderRadius: radii.none,
              }}
            >
              <Feather name="camera" size={32} color={colors.primary} />
            </Box>
          </Plate>
          <Text style={styles.message}>Camera access is needed to scan.</Text>
          {permission.canAskAgain === false ? (
            <>
              <Text style={styles.hint}>
                Camera permission is turned off. Allow it in system settings.
              </Text>
              <Button
                size="lg"
                plated
                onPress={() => Linking.openSettings()}
                className="rounded-none border"
                style={{
                  borderWidth: borders.width,
                  borderColor: colors.primary,
                  borderRadius: radii.none,
                  backgroundColor: colors.primary,
                }}
              >
                <ButtonText
                  style={{
                    fontFamily: fonts.mono,
                    textTransform: "uppercase",
                    letterSpacing: 0.06,
                    color: colors.onPrimary,
                  }}
                >
                  Open settings
                </ButtonText>
              </Button>
            </>
          ) : (
            <Button
              size="lg"
              plated
              onPress={requestPermission}
              className="rounded-none border"
              style={{
                borderWidth: borders.width,
                borderColor: colors.primary,
                borderRadius: radii.none,
                backgroundColor: colors.primary,
              }}
            >
              <ButtonText
                style={{
                  fontFamily: fonts.mono,
                  textTransform: "uppercase",
                  letterSpacing: 0.06,
                  color: colors.onPrimary,
                }}
              >
                Grant permission
              </ButtonText>
            </Button>
          )}
          <Button
            size="md"
            plated
            variant="outline"
            action="secondary"
            className="mt-3 rounded-none border"
            style={{
              minHeight: 44,
              borderWidth: borders.width,
              borderColor: colors.border,
              borderRadius: radii.none,
            }}
            onPress={() =>
              router.push({
                pathname: "/manual-entry",
                params: { meal: mealType, date: dateKey },
              })
            }
          >
            <ButtonText
              style={{
                fontFamily: fonts.mono,
                textTransform: "uppercase",
                letterSpacing: 0.04,
              }}
            >
              Add manually
            </ButtonText>
          </Button>
        </PageContainer>
        <FabCluster
          bottomOffset={insets.bottom + 20}
          insetX={16}
          left={
            <Fab icon="arrow-left" tone="surface" onPress={close} accessibilityLabel="Go back" />
          }
        />
      </View>
    )
  }

  const cameraActive = !results.length && !loading && !notFound && !mountError
  // Keep the camera mounted behind the "Looking up…" overlay so the session
  // does not flicker on every scan. Unmount only once results/not-found arrive.
  const showCamera = cameraActive || loading

  if (mountError) {
    return (
      <View style={styles.container}>
        <PageContainer>
          <Box className="flex-1 items-center justify-center px-3">
            <Plate>
              <Box
                className="h-16 w-16 items-center justify-center rounded-none border"
                style={{
                  backgroundColor: colors.surfaceAlt,
                  borderWidth: borders.width,
                  borderColor: colors.border,
                  borderRadius: radii.none,
                }}
              >
                <Feather name="video-off" size={28} color={colors.warning} />
              </Box>
            </Plate>
            <Text style={styles.notFoundText}>Camera failed to start.</Text>
            <Text style={styles.hint}>Check the lens permission, then try again.</Text>
            <Button
              size="md"
              plated
              variant="outline"
              action="secondary"
              className="mt-4 rounded-none border"
              style={{
                borderWidth: borders.width,
                borderColor: colors.border,
                borderRadius: radii.none,
              }}
              onPress={() => {
                setMountError(false)
                setCameraKey((k) => k + 1)
                resetForNextScan()
              }}
            >
              <ButtonText
                style={{
                  fontFamily: fonts.mono,
                  textTransform: "uppercase",
                  letterSpacing: 0.04,
                }}
              >
                Retry camera
              </ButtonText>
            </Button>
            <Plate>
              <Pressable
                style={styles.linkBtn}
                onPress={() => {
                  if (fromMealBuilder) {
                    resetForNextScan()
                    router.back()
                    return
                  }
                  router.replace({
                    pathname: "/log-meal",
                    params: { meal: mealType, date: dateKey },
                  })
                }}
                accessibilityRole="button"
                accessibilityLabel="Search foods manually"
              >
                <Text style={styles.linkBtnText}>Search manually</Text>
              </Pressable>
            </Plate>
          </Box>
        </PageContainer>
        <FabCluster
          bottomOffset={insets.bottom + 20}
          insetX={12}
          left={
            <Fab icon="arrow-left" tone="surface" onPress={close} accessibilityLabel="Go back" />
          }
        />
      </View>
    )
  }

  return (
    <View style={styles.container}>
      {showCamera ? (
        <CameraView
          key={cameraKey}
          style={styles.camera}
          facing="back"
          // expo-camera semantics are inverted from the name: 'off' means
          // continuous autofocus (correct for barcode scanning), 'on' means
          // autofocus once then lock. The native default is already
          // continuous on both platforms; set it explicitly to guard against
          // future default changes.
          autofocus="off"
          enableTorch={torchOn}
          barcodeScannerSettings={{
            barcodeTypes: ["ean13", "ean8", "upc_a", "upc_e", "code128", "qr", "datamatrix"],
          }}
          onMountError={() => {
            setMountError(true)
            setLoading(false)
            AccessibilityInfo.announceForAccessibility("Camera failed to start")
          }}
          onBarcodeScanned={
            scanned || loading
              ? undefined
              : ({ data }) => {
                  if (scanningRef.current) return
                  const normalized = normalizeBarcode(data)
                  if (!normalized) return
                  scanningRef.current = true
                  setScanned(true)
                  void lookupBarcode(normalized)
                }
          }
        />
      ) : (
        <PageContainer>
          {notFound ? (
            <Box className="flex-1 items-center justify-center px-3">
              <Plate>
                <Box
                  className="h-16 w-16 items-center justify-center rounded-none border"
                  style={{
                    backgroundColor: colors.surfaceAlt,
                    borderWidth: borders.width,
                    borderColor: colors.border,
                    borderRadius: radii.none,
                  }}
                >
                  <Feather name="alert-triangle" size={28} color={colors.warning} />
                </Box>
              </Plate>
              <Text style={styles.notFoundText}>No match for {lastBarcode}.</Text>
              <Button
                size="md"
                plated
                variant="outline"
                action="secondary"
                className="mt-4 rounded-none border"
                style={{
                  minHeight: 44,
                  borderWidth: borders.width,
                  borderColor: colors.border,
                  borderRadius: radii.none,
                }}
                onPress={confirmNotFound}
              >
                <ButtonText
                  style={{
                    fontFamily: fonts.mono,
                    textTransform: "uppercase",
                    letterSpacing: 0.04,
                  }}
                >
                  Search foods
                </ButtonText>
              </Button>
              <Button
                size="md"
                plated
                variant="outline"
                action="secondary"
                className="mt-2 rounded-none border"
                style={{
                  minHeight: 44,
                  borderWidth: borders.width,
                  borderColor: colors.primary,
                  borderRadius: radii.none,
                }}
                onPress={() =>
                  router.push({
                    pathname: "/manual-entry",
                    params: { meal: mealType, date: dateKey },
                  })
                }
              >
                <ButtonText
                  style={{
                    fontFamily: fonts.mono,
                    textTransform: "uppercase",
                    letterSpacing: 0.04,
                    color: colors.primaryStrong,
                  }}
                >
                  Add manually
                </ButtonText>
              </Button>
              <Plate>
                <Pressable
                  style={styles.linkBtn}
                  onPress={resetForNextScan}
                  accessibilityRole="button"
                  accessibilityLabel="Scan another barcode"
                >
                  <Text style={styles.linkBtnText}>Scan again</Text>
                </Pressable>
              </Plate>
            </Box>
          ) : (
            <BarcodeMatchesList
              results={results}
              lastBarcode={lastBarcode}
              onPick={openFood}
              onRescan={resetForNextScan}
            />
          )}
        </PageContainer>
      )}

      {cameraActive ? <Viewfinder /> : null}

      {loading && (
        <View style={styles.overlay} accessibilityLiveRegion="polite">
          <View style={styles.overlayCard}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={[styles.overlayText, { color: colors.text }]}>
              Looking up {lastBarcode}...
            </Text>
          </View>
        </View>
      )}

      <FabCluster
        bottomOffset={insets.bottom + 20}
        insetX={12}
        left={<Fab icon="arrow-left" tone="surface" onPress={close} accessibilityLabel="Go back" />}
        right={
          cameraActive ? (
            <Fab
              tone={torchOn ? "primary" : "surface"}
              icon={torchOn ? "zap" : "zap-off"}
              onPress={() => setTorchOn((v) => !v)}
              accessibilityLabel={torchOn ? "Turn flashlight off" : "Turn flashlight on"}
            />
          ) : undefined
        }
      />
    </View>
  )
}

const createStyles = (colors: ColorPalette) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    camera: { flex: 1 },
    list: { flex: 1 },
    webScanContent: { padding: spacing.lg, paddingTop: spacing.sm },
    webScanTitle: {
      color: colors.text,
      fontSize: 16,
      fontWeight: "700",
      fontFamily: fonts.mono,
      textTransform: "uppercase",
      letterSpacing: 0.04,
      marginBottom: spacing.xs,
      textAlign: "center",
    },
    webScanHint: {
      color: colors.textMuted,
      fontSize: 14,
      lineHeight: 20,
      fontFamily: fonts.mono,
      marginBottom: spacing.lg,
      textAlign: "center",
    },
    notFoundText: {
      color: colors.text,
      fontSize: 14,
      fontFamily: fonts.mono,
      textTransform: "uppercase",
      letterSpacing: 0.04,
      textAlign: "center",
      marginTop: spacing.sm,
    },
    linkBtn: {
      marginTop: spacing.md,
      paddingHorizontal: spacing.lg,
      paddingVertical: 10,
      backgroundColor: colors.surface,
      borderWidth: borders.width,
      borderColor: colors.border,
      borderRadius: radii.none,
    },
    linkBtnText: {
      color: colors.primary,
      fontWeight: "700",
      fontSize: 12,
      fontFamily: fonts.mono,
      textTransform: "uppercase",
      letterSpacing: 0.06,
    },
    matchesHeader: {
      padding: spacing.md,
      gap: spacing.md,
    },
    matchesTitleWrap: {
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.sm,
    },
    pickerTitle: {
      color: colors.text,
      fontSize: 14,
      fontWeight: "700",
      fontFamily: fonts.mono,
      textTransform: "uppercase",
      letterSpacing: 0.04,
      flex: 1,
    },
    scanAgainBtn: {
      ...plateShadow(colors),
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      alignSelf: "flex-start",
      paddingHorizontal: spacing.lg,
      paddingVertical: 10,
      borderRadius: radii.none,
      borderWidth: borders.width,
      borderColor: colors.primary,
      backgroundColor: colors.primary,
    },
    scanAgainText: {
      color: colors.onPrimary,
      fontWeight: "700",
      fontFamily: fonts.mono,
      textTransform: "uppercase",
      letterSpacing: 0.06,
      fontSize: 12,
    },
    center: {
      flex: 1,
      backgroundColor: colors.background,
    },
    centerContent: {
      flex: 1,
      justifyContent: "center",
      alignItems: "center",
      padding: spacing.lg,
    },
    message: {
      color: colors.text,
      textAlign: "center",
      marginTop: spacing.md,
      fontSize: 14,
      fontWeight: "700",
      fontFamily: fonts.mono,
      textTransform: "uppercase",
      letterSpacing: 0.04,
    },
    hint: {
      color: colors.textMuted,
      textAlign: "center",
      marginBottom: spacing.lg,
      marginTop: spacing.sm,
      maxWidth: 280,
      fontFamily: fonts.mono,
      fontSize: 13,
    },
    overlay: {
      ...StyleSheet.absoluteFill,
      backgroundColor: "rgba(0,0,0,0.55)",
      alignItems: "center",
      justifyContent: "center",
    },
    overlayCard: {
      ...plateShadow(colors),
      alignItems: "center",
      backgroundColor: colors.surface,
      borderRadius: radii.none,
      borderWidth: borders.width,
      borderColor: colors.border,
      padding: spacing.lg,
      minWidth: 200,
      elevation: 0,
    },
    overlayText: {
      marginTop: spacing.md,
      fontSize: 12,
      fontWeight: "700",
      fontFamily: fonts.mono,
      textTransform: "uppercase",
      letterSpacing: 0.04,
      color: colors.textMuted,
    },
  })
