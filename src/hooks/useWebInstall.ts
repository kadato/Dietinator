import { useSyncExternalStore } from "react"
import { Platform } from "react-native"
import {
  SERVER_WEB_INSTALL_SNAPSHOT,
  getWebInstallSnapshot,
  initWebInstall,
  subscribeWebInstall,
  type WebInstallState,
} from "@/utils/web-install"

function subscribe(onStoreChange: () => void): () => void {
  if (Platform.OS !== "web") return () => undefined
  initWebInstall()
  return subscribeWebInstall(onStoreChange)
}

function getSnapshot(): WebInstallState {
  if (Platform.OS !== "web") return SERVER_WEB_INSTALL_SNAPSHOT
  return getWebInstallSnapshot()
}

function getServerSnapshot(): WebInstallState {
  return SERVER_WEB_INSTALL_SNAPSHOT
}

/** Current Web Install API availability. It is always unavailable off web. */
export function useWebInstall(): WebInstallState {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}
