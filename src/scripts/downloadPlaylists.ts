import {Playlist, SpotifyApi, TrackItem} from "@spotify/web-api-ts-sdk"
import dotenv from "dotenv"
import {spawn} from "child_process"
import path from "path"
import fs from "fs/promises"

dotenv.config()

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

console.log("Initializing Spotify API...")

const api = SpotifyApi.withClientCredentials(
  process.env.SPOTIFY_API_CLIENT_ID!,
  process.env.SPOTIFY_API_CLIENT_SECRET!,
  scopes
)

async function main(): Promise<void> {
  const userPlaylists = await api.playlists.getUsersPlaylists(process.env.SPOTIFY_USER_ID!)
  const downloadablePlaylists = userPlaylists.items.filter((playlist) => {
    return playlist.name.toUpperCase().includes("xdj".toUpperCase())
  })

  await downloadPlaylists(downloadablePlaylists)
}

async function downloadPlaylists(playlists: Playlist<TrackItem>[]): Promise<void> {
  const baseDir = "/downloads"
  await fs.mkdir(baseDir, {recursive: true})

  for (let i = 0; i < playlists.length; i++) {
    const playlist = playlists[i]
    try {
      const playlistDir = path.join(baseDir, sanitizeDirectoryName(playlist.name))
      await fs.mkdir(playlistDir, {recursive: true})

      console.log(`Downloading playlist "${playlist.name}" to ${playlistDir}`)

      const spotdl = spawn("/usr/local/bin/spotdl", [
        playlist.external_urls.spotify,
        "--threads", "2",                    // Limit parallel downloads to reduce API load
        "--max-retries", "10",               // More retries for rate-limited requests
        "--archive", "/downloads/.spotdl_archive"  // Track downloaded songs to avoid re-querying
      ], {
        cwd: playlistDir,
        stdio: ["inherit", "pipe", "pipe"],
      })

      spotdl.stdout.pipe(process.stdout)
      spotdl.stderr.pipe(process.stderr)

      spotdl.stdout.on("data", (data) => {
        process.stdout.write(`[${playlist.name}] ${data}`)
      })

      spotdl.stderr.on("data", (data) => {
        process.stderr.write(`[${playlist.name}] Error: ${data}`)
      })

      await new Promise<void>((resolve, reject) => {
        spotdl.on("close", (code) => {
          if (code === 0) {
            console.log(`\nSuccessfully downloaded playlist: ${playlist.name}`)
            resolve()
          } else {
            reject(new Error(`spotdl process exited with code ${code}`))
          }
        })
      })

      // Add delay between playlists to avoid rate limiting (except after last playlist)
      if (i < playlists.length - 1) {
        console.log("Waiting 20 seconds before next playlist to avoid rate limits...")
        await new Promise(resolve => setTimeout(resolve, 20000))
      }
    } catch (error) {
      console.error(`Error processing playlist "${playlist.name}":`, error)

      // Also wait after errors to avoid compounding rate limit issues
      if (i < playlists.length - 1) {
        console.log("Waiting 20 seconds before next playlist...")
        await new Promise(resolve => setTimeout(resolve, 20000))
      }
    }
  }
}

function sanitizeDirectoryName(name: string): string {
  return name
    .replace(/[<>:"/\\|?*]/g, "") // Remove invalid characters
    .replace(/\s+/g, "_") // Replace spaces with underscores
    .trim()
}

main().catch(console.error)
