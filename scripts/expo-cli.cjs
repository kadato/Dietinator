const path = require("path")

// Metro's web bundle (and full cache-crawl rebuilds) can exceed Node's
// default ~2GB heap on this project and OOM mid-bundle (the progress bar
// stalls around 0% and the process dies with "heap out of memory").
// Scale the heap to half of system RAM (clamped to 2–6 GB) so a single Node
// process never starves low-RAM hosts or WSL2 VMs.
if (
  !process.execArgv.some((arg) => arg.startsWith("--max-old-space-size")) &&
  !/max-old-space-size/.test(process.env.NODE_OPTIONS || "")
) {
  const os = require("node:os")
  const { spawnSync } = require("node:child_process")
  const totalMemMb = Math.floor(os.totalmem() / (1024 * 1024))
  const heapMb = Math.min(6144, Math.max(2048, Math.floor(totalMemMb * 0.5)))
  const result = spawnSync(
    process.execPath,
    [`--max-old-space-size=${heapMb}`, __filename, ...process.argv.slice(2)],
    { stdio: "inherit", env: process.env },
  )
  process.exit(result.status ?? 1)
}

const version = process.versions.node
const [major, minor, patch] = version.split(".").map(Number)
const meetsExpo =
  major > 20 || (major === 20 && minor > 19) || (major === 20 && minor === 19 && patch >= 4)

if (!meetsExpo) {
  const fakeNodePkg = process.execPath.includes(`${path.sep}node_modules${path.sep}node${path.sep}`)

  console.error("")
  console.error(`Node ${version} is below Expo SDK 56 minimum (20.19.4).`)
  console.error(`Node executable: ${process.execPath}`)
  if (fakeNodePkg) {
    console.error("")
    console.error('The npm package named "node" in your home folder is shadowing real Node.js.')
    console.error("Remove it, then reopen the terminal:")
    console.error("  cd %USERPROFILE%")
    console.error("  npm uninstall node")
    console.error("  nvm use 22")
  } else {
    console.error("")
    console.error("Use a supported Node version, then retry:")
    console.error("  nvm use 22")
    console.error("  node -v          (must show v22.x or newer)")
  }
  console.error("  npm start")
  console.error("")
  process.exit(1)
}

require(path.join(__dirname, "..", "node_modules", "expo", "bin", "cli"))
