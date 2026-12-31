import React, { createContext, useContext, useEffect, useMemo, useState } from "react"
import NetInfo from "@react-native-community/netinfo"

type NetworkContextValue = {
  /** Best-effort connectivity. Unknown/offline means the app is offline. */
  isOnline: boolean
}

const NetworkContext = createContext<NetworkContextValue>({ isOnline: true })

export function NetworkProvider({ children }: { children: React.ReactNode }) {
  const [isOnline, setIsOnline] = useState(true)

  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state) => {
      // Treat captive portals or dead tunnels (isInternetReachable === false)
      // as offline so the UI surfaces offline state immediately instead of stalling.
      setIsOnline(state.isConnected !== false && state.isInternetReachable !== false)
    })
    return unsubscribe
  }, [])

  const value = useMemo(() => ({ isOnline }), [isOnline])

  return <NetworkContext.Provider value={value}>{children}</NetworkContext.Provider>
}

export function useNetwork(): NetworkContextValue {
  return useContext(NetworkContext)
}
