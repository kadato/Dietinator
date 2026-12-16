import type React from "react"
import { useMemo, useState } from "react"
import { Tabs } from "expo-router"
import { Feather } from "@expo/vector-icons"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { Platform, Linking, Pressable, View } from "react-native"
import { useTheme } from "@/hooks/useTheme"
import { useLayout } from "@/hooks/useLayout"
import { RELEASE_PAGE_URL } from "@/services/updates"
import { layout, borders, radii, voltOf, onVoltOf } from "@/theme"
import { Text } from "@ui/text"
import { StatusBarGuard } from "@/components/StatusBarGuard"
import { Plate } from "@/components/Plate"

type TabBarProps = Parameters<NonNullable<React.ComponentProps<typeof Tabs>["tabBar"]>>[0]

function AppTabBar({ state, descriptors, navigation }: TabBarProps) {
  const { colors } = useTheme()
  const { isWide } = useLayout()
  const insets = useSafeAreaInsets()
  // Desktop affordance: the rail item's rule tints toward ink on hover.
  // Pressable's style callback has no hovered flag in core RN types, so the
  // rail tracks it via hover events (web-only, no-op on touch).
  // Fabric on Android drops Pressable style functions, so press is tracked via state.
  const [hoveredRoute, setHoveredRoute] = useState<string | null>(null)
  const [pressedRoute, setPressedRoute] = useState<string | null>(null)

  const visibleRoutes = state.routes.filter((route: (typeof state.routes)[number]) => {
    const descriptor = descriptors[route.key]
    const options = descriptor?.options as
      { href?: string | null; tabBarItemStyle?: { display?: string } } | undefined
    // expo-router strips `href` from the options it passes to a custom tab bar
    // and marks hidden tabs via `tabBarItemStyle: { display: "none" }` instead
    // (TabsClient replaces href with a tabBarButton that renders null).
    const hiddenByHref = options?.href === null
    const hiddenByStyle = options?.tabBarItemStyle?.display === "none"
    return !hiddenByHref && !hiddenByStyle
  })

  if (isWide) {
    // Wide rail mirrors the mobile dock rotated vertical: separated keys
    // on the paper, each on its own hard plate over transparent ground, no
    // enclosing sheet. The outer shell centers the app at 1364 with 20px
    // gutters. Sticky on web so it stays reachable without chasing the top
    // of a tall diary.
    return (
      <View
        accessibilityRole="none"
        accessibilityLabel={undefined}
        style={[
          {
            width: layout.sideTabWidth,
            flexShrink: 0,
            alignSelf: "flex-start",
            marginLeft: insets.left > 0 ? insets.left : 0,
            marginRight: layout.shellGap,
            paddingTop: insets.top > 0 ? 12 : 16,
            paddingBottom: insets.bottom > 0 ? insets.bottom + 12 : 16,
            paddingLeft: 6,
            paddingRight: 6,
            alignItems: "center",
            justifyContent: "flex-start",
            gap: 8,
          },
          Platform.OS === "web"
            ? ({
                position: "sticky",
                top: layout.shellPadding,
                maxHeight: `calc(100vh - ${layout.shellPadding * 2}px)`,
              } as never)
            : undefined,
        ]}
      >
        {/* Brand key. Full-width primary stamp, same key language. */}
        <Plate style={{ flexShrink: 0 }}>
          <View
            style={{
              width: layout.sideTabItemWidth,
              height: 48,
              borderWidth: borders.width,
              borderColor: colors.border,
              backgroundColor: colors.primary,
              alignItems: "center",
              justifyContent: "center",
            }}
            accessibilityLabel="Dietinator"
          >
            <Text
              style={{
                color: colors.onPrimary,
                fontFamily: "Departure Mono",
                fontSize: 22,
                lineHeight: 22,
                fontWeight: "700",
                textAlign: "center",
              }}
            >
              D
            </Text>
          </View>
        </Plate>

        {/* Rail items. Compact square keys. */}
        <View
          accessibilityRole="tablist"
          style={{ alignItems: "center", justifyContent: "flex-start", gap: 8, width: "100%" }}
        >
          {visibleRoutes.map((route: (typeof state.routes)[number]) => {
            const { options } = descriptors[route.key]
            const isFocused = state.routes[state.index]?.key === route.key
            const label =
              options.tabBarLabel !== undefined
                ? options.tabBarLabel
                : options.title !== undefined
                  ? options.title
                  : route.name

            const onPress = () => {
              const event = navigation.emit({
                type: "tabPress",
                target: route.key,
                canPreventDefault: true,
              })
              if (event.defaultPrevented) return
              // Settings keeps its drilldown in the `section` query param. Tab screens stay
              // mounted, so the param survives tab switches. Tapping the tab (whether it is
              // already focused or not) should land on the hub, not the previous drilldown.
              if (route.name === "settings") {
                navigation.navigate(route.name, { section: undefined })
                return
              }
              if (!isFocused) {
                navigation.navigate(route.name, route.params)
              }
            }

            const onLongPress = () => {
              navigation.emit({
                type: "tabLongPress",
                target: route.key,
              })
            }

            const inactiveColor = colors.textMuted
            // Vivid terminal: each destination owns its active hue so the rail
            // reads as a legend. Today is primary blue, AI is violet, Stats is
            // green, Settings is amber. All clear contrast with white or ink.
            const activeBg =
              route.name === "ai"
                ? (colors.weight ?? colors.primary)
                : route.name === "stats"
                  ? (colors.success ?? colors.primary)
                  : route.name === "settings"
                    ? colors.warning
                    : colors.primary
            const activeFg = route.name === "settings" ? colors.onWarning : colors.onPrimary

            return (
              <Plate key={route.key} style={{ flexShrink: 0 }}>
                <Pressable
                  accessibilityRole="tab"
                  accessibilityState={isFocused ? { selected: true } : {}}
                  accessibilityLabel={
                    options.tabBarAccessibilityLabel ??
                    (typeof label === "string" ? label : route.name)
                  }
                  onPress={onPress}
                  onLongPress={onLongPress}
                  onHoverIn={() => setHoveredRoute(route.key)}
                  onHoverOut={() => setHoveredRoute(null)}
                  onPressIn={() => setPressedRoute(route.key)}
                  onPressOut={() => setPressedRoute(null)}
                  hitSlop={12}
                  style={{
                    width: layout.sideTabItemWidth,
                    height: 56,
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 2,
                    paddingVertical: 3,
                    borderRadius: radii.none,
                    borderWidth: borders.width,
                    borderColor: isFocused || hoveredRoute === route.key ? activeBg : colors.border,
                    backgroundColor: isFocused
                      ? activeBg
                      : pressedRoute === route.key || hoveredRoute === route.key
                        ? colors.surfaceAlt
                        : colors.surface,
                    transform:
                      pressedRoute === route.key
                        ? [{ translateX: 3 }, { translateY: 3 }]
                        : undefined,
                    cursor: "pointer",
                  }}
                >
                  <View
                    style={{
                      width: 24,
                      height: 24,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    {options.tabBarIcon?.({
                      focused: isFocused,
                      color: isFocused ? activeFg : inactiveColor,
                      size: 20,
                    })}
                  </View>
                  <Text
                    size="2xs"
                    bold={isFocused}
                    style={{
                      color: isFocused ? activeFg : inactiveColor,
                      fontSize: 11,
                      lineHeight: 13,
                      letterSpacing: 0.1,
                      textTransform: "uppercase",
                      textAlign: "center",
                      width: "100%",
                    }}
                    numberOfLines={1}
                  >
                    {typeof label === "string" ? label : route.name}
                  </Text>
                </Pressable>
              </Plate>
            )
          })}
        </View>

        {/* Primary action. A volt key below the tabs. It asks the Today
            screen to open the log sheet via the todayAction param, so the
            sheet keeps the date selected there. Kept out of the tab
            semantics (role="button", not a tab) so tab queries stay clean. */}
        <Plate style={{ flexShrink: 0, marginTop: 8 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Log food into diary"
            onPress={() => navigation.navigate("index", { todayAction: `log-food-${Date.now()}` })}
            onPressIn={() => setPressedRoute("log-food")}
            onPressOut={() => setPressedRoute(null)}
            style={{
              width: layout.sideTabItemWidth,
              height: 56,
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 2,
              paddingVertical: 3,
              borderRadius: radii.none,
              borderWidth: borders.width,
              borderColor: colors.border,
              backgroundColor: voltOf(colors),
              transform:
                pressedRoute === "log-food" ? [{ translateX: 3 }, { translateY: 3 }] : undefined,
              cursor: "pointer",
            }}
          >
            <View
              style={{
                width: 24,
                height: 24,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Feather name="plus" size={20} color={onVoltOf(colors)} />
            </View>
            <Text
              size="2xs"
              bold
              style={{
                color: onVoltOf(colors),
                fontSize: 11,
                lineHeight: 13,
                letterSpacing: 0.1,
                textTransform: "uppercase",
                textAlign: "center",
                width: "100%",
              }}
              numberOfLines={1}
            >
              Log food
            </Text>
          </Pressable>
        </Plate>

        {/* Keyboard shortcuts help (web only). Same todayAction route as
            Log food; Today opens the shortcuts sheet and clears the param. */}
        {Platform.OS === "web" ? (
          <Plate style={{ flexShrink: 0 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Show keyboard shortcuts"
              onPress={() =>
                navigation.navigate("index", { todayAction: `shortcuts-${Date.now()}` })
              }
              onHoverIn={() => setHoveredRoute("shortcuts")}
              onHoverOut={() => setHoveredRoute(null)}
              onPressIn={() => setPressedRoute("shortcuts")}
              onPressOut={() => setPressedRoute(null)}
              style={{
                width: layout.sideTabItemWidth,
                height: 48,
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: 2,
                paddingVertical: 3,
                borderRadius: radii.none,
                borderWidth: borders.width,
                borderColor: hoveredRoute === "shortcuts" ? colors.primary : colors.border,
                backgroundColor:
                  pressedRoute === "shortcuts" || hoveredRoute === "shortcuts"
                    ? colors.surfaceAlt
                    : colors.surface,
                transform:
                  pressedRoute === "shortcuts" ? [{ translateX: 3 }, { translateY: 3 }] : undefined,
                cursor: "pointer",
              }}
            >
              <View
                style={{
                  width: 24,
                  height: 24,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Feather
                  name="help-circle"
                  size={18}
                  color={hoveredRoute === "shortcuts" ? colors.primary : colors.textMuted}
                />
              </View>
              <Text
                size="2xs"
                style={{
                  color: hoveredRoute === "shortcuts" ? colors.primary : colors.textMuted,
                  fontSize: 11,
                  lineHeight: 13,
                  letterSpacing: 0.1,
                  textTransform: "uppercase",
                  textAlign: "center",
                  width: "100%",
                }}
                numberOfLines={1}
              >
                Shortcuts
              </Text>
            </Pressable>
          </Plate>
        ) : null}

        {/* Source link. A quieter plated key below the tabs, separated by
            a wider gap instead of a divider rule. Kept out of the tab
            semantics with role="link" so tab queries stay clean. */}
        <Plate style={{ flexShrink: 0, marginTop: 8 }}>
          <Pressable
            accessibilityRole="link"
            accessibilityLabel="Open Dietinator GitHub repository"
            accessibilityHint="Opens the source repository in a new tab"
            onPress={() => Linking.openURL(RELEASE_PAGE_URL).catch(() => undefined)}
            onHoverIn={() => setHoveredRoute("github")}
            onHoverOut={() => setHoveredRoute(null)}
            onPressIn={() => setPressedRoute("github")}
            onPressOut={() => setPressedRoute(null)}
            style={{
              width: layout.sideTabItemWidth,
              height: 48,
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 2,
              paddingVertical: 3,
              borderRadius: radii.none,
              borderWidth: borders.width,
              borderColor: hoveredRoute === "github" ? colors.primary : colors.border,
              backgroundColor:
                pressedRoute === "github" || hoveredRoute === "github"
                  ? colors.surfaceAlt
                  : colors.surface,
              transform:
                pressedRoute === "github" ? [{ translateX: 3 }, { translateY: 3 }] : undefined,
              cursor: "pointer",
            }}
          >
            <View
              style={{
                width: 24,
                height: 24,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Feather
                name="github"
                size={18}
                color={hoveredRoute === "github" ? colors.primary : colors.textMuted}
              />
            </View>
            <Text
              size="2xs"
              style={{
                color: hoveredRoute === "github" ? colors.primary : colors.textMuted,
                fontSize: 11,
                lineHeight: 13,
                letterSpacing: 0.1,
                textTransform: "uppercase",
                textAlign: "center",
                width: "100%",
              }}
              numberOfLines={1}
            >
              GitHub
            </Text>
          </Pressable>
        </Plate>
      </View>
    )
  }

  // Mobile navigation: four separated keys on the paper, each on its own
  // plate. No merged strip, no shared rule. Labels ride at every width.
  const tabBarHeight = layout.tabBarHeight
  const bottomInset = insets.bottom
  return (
    <View
      accessibilityRole="tablist"
      style={{
        paddingHorizontal: 12 + insets.left,
        paddingRight: 12 + insets.right,
        paddingTop: 4,
        paddingBottom: 12 + bottomInset,
        backgroundColor: "transparent",
      }}
    >
      <View style={{ flexDirection: "row", gap: 8 }}>
        {visibleRoutes.map((route: (typeof state.routes)[number]) => {
          const { options } = descriptors[route.key]
          const isFocused = state.routes[state.index]?.key === route.key
          const label =
            options.tabBarLabel !== undefined
              ? options.tabBarLabel
              : options.title !== undefined
                ? options.title
                : route.name

          const onPress = () => {
            const event = navigation.emit({
              type: "tabPress",
              target: route.key,
              canPreventDefault: true,
            })
            if (event.defaultPrevented) return
            if (route.name === "settings") {
              navigation.navigate(route.name, { section: undefined })
              return
            }
            if (!isFocused) {
              navigation.navigate(route.name, route.params)
            }
          }

          const onLongPress = () => {
            navigation.emit({
              type: "tabLongPress",
              target: route.key,
            })
          }

          const inactiveColor = colors.textMuted
          const activeBg =
            route.name === "ai"
              ? (colors.weight ?? colors.primary)
              : route.name === "stats"
                ? (colors.success ?? colors.primary)
                : route.name === "settings"
                  ? colors.warning
                  : colors.primary
          const activeFg = route.name === "settings" ? colors.onWarning : colors.onPrimary

          return (
            <Plate key={route.key} style={{ flex: 1 }}>
              <Pressable
                accessibilityRole="tab"
                accessibilityState={isFocused ? { selected: true } : {}}
                accessibilityLabel={
                  options.tabBarAccessibilityLabel ??
                  (typeof label === "string" ? label : route.name)
                }
                onPress={onPress}
                onLongPress={onLongPress}
                onPressIn={() => setPressedRoute(route.key)}
                onPressOut={() => setPressedRoute(null)}
                hitSlop={{ top: 8, bottom: 8, left: 0, right: 0 }}
                style={{
                  height: tabBarHeight,
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 2,
                  paddingVertical: 3,
                  backgroundColor: isFocused ? activeBg : colors.surface,
                  transform:
                    pressedRoute === route.key ? [{ translateX: 3 }, { translateY: 3 }] : undefined,
                  borderWidth: borders.width,
                  borderColor: colors.border,
                  borderRadius: radii.none,
                }}
              >
                <View
                  style={{
                    width: 24,
                    height: 24,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {options.tabBarIcon?.({
                    focused: isFocused,
                    color: isFocused ? activeFg : inactiveColor,
                    size: 20,
                  })}
                </View>
                <Text
                  size="2xs"
                  bold={isFocused}
                  style={{
                    color: isFocused ? activeFg : inactiveColor,
                    fontSize: 11,
                    lineHeight: 13,
                    letterSpacing: 0.1,
                    textTransform: "uppercase",
                    textAlign: "center",
                    width: "100%",
                  }}
                  numberOfLines={1}
                >
                  {typeof label === "string" ? label : route.name}
                </Text>
              </Pressable>
            </Plate>
          )
        })}
      </View>
    </View>
  )
}

function renderTabBar(props: TabBarProps) {
  return <AppTabBar {...props} />
}

export default function TabLayout() {
  const { colors } = useTheme()
  const { isWide } = useLayout()
  const isWideWeb = isWide && Platform.OS === "web"

  const screenOptions = useMemo(
    () => ({
      headerStyle: { backgroundColor: colors.background },
      headerTintColor: colors.textOnBackground,
      headerShown: false,
      tabBarPosition: (isWide ? "left" : "bottom") as "left" | "bottom",
    }),
    [colors.background, colors.textOnBackground, isWide],
  )

  return (
    <View
      style={{
        flex: 1,
        width: isWideWeb ? "100%" : undefined,
        backgroundColor: isWideWeb ? "transparent" : colors.background,
      }}
    >
      <StatusBarGuard />
      <View
        style={
          isWideWeb
            ? {
                width: "100%",
                maxWidth: layout.shellMaxWidth,
                alignSelf: "center",
                marginLeft: "auto" as never,
                marginRight: "auto" as never,
                padding: layout.shellPadding,
                flex: 1,
                minHeight: 0,
              }
            : { flex: 1, minHeight: 0 }
        }
      >
        <Tabs tabBar={renderTabBar} screenOptions={screenOptions}>
          <Tabs.Screen
            name="index"
            options={{
              title: "Today",
              headerShown: false,
              tabBarAccessibilityLabel: "Today",
              tabBarIcon: ({ color, size }) => (
                <Feather name="calendar" size={size} color={color} />
              ),
            }}
          />
          <Tabs.Screen
            name="ai"
            options={{
              title: "AI",
              headerShown: false,
              tabBarAccessibilityLabel: "AI Assistant",
              tabBarIcon: ({ color, size }) => <Feather name="cpu" size={size} color={color} />,
            }}
          />
          <Tabs.Screen
            name="stats"
            options={{
              title: "Stats",
              headerShown: false,
              tabBarAccessibilityLabel: "Stats",
              tabBarIcon: ({ color, size }) => (
                <Feather name="bar-chart-2" size={size} color={color} />
              ),
            }}
          />
          <Tabs.Screen
            name="settings"
            options={{
              title: "Settings",
              headerShown: false,
              tabBarAccessibilityLabel: "Settings",
              tabBarIcon: ({ color, size }) => (
                <Feather name="settings" size={size} color={color} />
              ),
            }}
          />
        </Tabs>
      </View>
    </View>
  )
}
