import appConfig from "../../app.json"

describe("Android back navigation config", () => {
  it("keeps predictive back off so BackHandler works on Android 13-15", () => {
    expect(appConfig.expo.android.predictiveBackGestureEnabled).toBe(false)
  })
})
