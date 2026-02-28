import {Playlist, SpotifyApi, TrackItem} from "@spotify/web-api-ts-sdk"
import dotenv from "dotenv"
import {spawn} from "child_process"
import path from "path"
import fs from "fs/promises"

dotenv.config()

function log(tag: string, message: string): void {
  const timestamp = new Date().toLocaleTimeString("en-US", {hour12: false})
  console.log(`[${timestamp}] [${tag}] ${message}`)
}

// Validate required environment variables
const requiredEnvVars = ["SPOTIFY_API_CLIENT_ID", "SPOTIFY_API_CLIENT_SECRET", "SPOTIFY_USER_ID"]
for (const envVar of requiredEnvVars) {
  if (!process.env[envVar]) {
    console.error(`Error: Missing required environment variable: ${envVar}`)
    process.exit(1)
  }
}

const scopes = [
  "user-read-private",
  "user-read-email",
  "playlist-read-private",
  "playlist-read-collaborative",
  "user-library-read",
  "user-read-playback-state",
  "user-read-recently-played",
  "user-top-read",
]

log("INIT", "Initializing Spotify API...")

const api = SpotifyApi.withClientCredentials(
  process.env.SPOTIFY_API_CLIENT_ID!,
  process.env.SPOTIFY_API_CLIENT_SECRET!,
  scopes
)

async function main(): Promise<void> {
  log("API", `Fetching playlists for user ${process.env.SPOTIFY_USER_ID}...`)
  const userPlaylists = await api.playlists.getUsersPlaylists(process.env.SPOTIFY_USER_ID!)
  const downloadablePlaylists = userPlaylists.items.filter((playlist) => {
    return playlist.name.toUpperCase().includes("xdj".toUpperCase())
  })

  log("API", `Found ${userPlaylists.items.length} playlists, ${downloadablePlaylists.length} match "xdj" filter`)

  await downloadPlaylists(downloadablePlaylists)
}

async function downloadPlaylists(playlists: Playlist<TrackItem>[]): Promise<void> {
  const baseDir = "/downloads"
  await fs.mkdir(baseDir, {recursive: true})

  // Clear stale spotipy cache to prevent reuse of rate-limited tokens
  const spotipyCache = path.join(process.env.HOME || "/root", ".spotdl", ".spotipy")
  await fs.rm(spotipyCache, {force: true}).catch(() => {})
  log("INIT", "Cleared spotipy token cache")

  let successCount = 0

  for (let i = 0; i < playlists.length; i++) {
    const playlist = playlists[i]
    const label = `PLAYLIST ${i + 1}/${playlists.length}`
    try {
      const playlistDir = path.join(baseDir, sanitizeDirectoryName(playlist.name))
      await fs.mkdir(playlistDir, {recursive: true})

      log(label, `Starting "${playlist.name}" (${playlist.tracks.total} tracks)`)

      const spotdl = spawn("/usr/local/bin/spotdl", [
        playlist.external_urls.spotify,
        "--client-id", process.env.SPOTIFY_API_CLIENT_ID!,
        "--client-secret", process.env.SPOTIFY_API_CLIENT_SECRET!,
        "--threads", "2",
        "--max-retries", "10",
        "--archive", path.join(playlistDir, ".spotdl_archive"),
        "--simple-tui",
      ], {
        cwd: playlistDir,
        stdio: ["inherit", "pipe", "pipe"],
      })

      spotdl.stdout.on("data", (data: Buffer) => {
        process.stdout.write(`[${playlist.name}] ${data}`)
      })

      spotdl.stderr.on("data", (data: Buffer) => {
        process.stderr.write(`[${playlist.name}] Error: ${data}`)
      })

      await new Promise<void>((resolve, reject) => {
        spotdl.on("close", (code) => {
          if (code === 0) {
            log(label, `spotdl exited with code 0 — success`)
            successCount++
            resolve()
          } else {
            log(label, `spotdl exited with code ${code}`)
            reject(new Error(`spotdl process exited with code ${code}`))
          }
        })
      })

      // Add delay between playlists to avoid rate limiting (except after last playlist)
      if (i < playlists.length - 1) {
        log("WAIT", "Pausing 20s before next playlist...")
        await new Promise(resolve => setTimeout(resolve, 20000))
      }
    } catch (error) {
      log("ERROR", `Playlist "${playlist.name}" failed: ${error instanceof Error ? error.message : error}`)

      // Also wait after errors to avoid compounding rate limit issues
      if (i < playlists.length - 1) {
        log("WAIT", "Pausing 20s before next playlist...")
        await new Promise(resolve => setTimeout(resolve, 20000))
      }
    }
  }

  log("DONE", `Completed ${successCount}/${playlists.length} playlists successfully`)
}

function sanitizeDirectoryName(name: string): string {
  return name
    .replace(/[<>:"/\\|?*]/g, "") // Remove invalid characters
    .replace(/\s+/g, "_") // Replace spaces with underscores
    .trim()
}

main().catch(console.error)
