# BeatHarvest v2

Automated Spotify playlist downloader using spotdl. Simple, containerized, and runs on-demand.

## Overview

BeatHarvest v2 is a streamlined Docker-based tool that downloads Spotify playlists to your local machine. It supports two modes:
- **Sync mode**: Automatically downloads all playlists with "xdj" in the name from your Spotify account
- **Download mode**: One-off downloads of specific tracks or playlists via URL (perfect for DJ sets)

## Architecture

- **Docker container**: Runs Node.js + Python + spotdl in isolated environment with locked dependency versions
- **Volume mounts**: Source code and .env mounted at runtime (no rebuild needed for code changes)
- **Single-shot execution**: Runs once and exits (no cron daemon)
- **Local invocation**: Run via command-line script whenever you want
- **Rate limiting**: Built-in delays and throttling to avoid Spotify API rate limits

## Prerequisites

- Docker Desktop for Mac
- Spotify API credentials (client ID and secret)
- Your Spotify user ID

## Locked Versions

All dependencies are pinned to ensure reproducible builds:
- Node.js: `20.19.5`
- Python: `3.11.2`
- spotdl: `4.4.3`
- npm packages: All locked to exact versions (no `^` or `~`)

## Setup

### 1. Configure Environment Variables

Create a `.env` file in the backend directory with your Spotify credentials:

```bash
cp .env_template .env
```

Edit `.env` and fill in your credentials:

```
SPOTIFY_API_CLIENT_ID=your_client_id_here
SPOTIFY_API_CLIENT_SECRET=your_client_secret_here
SPOTIFY_USER_ID=your_spotify_username
```

### 2. Install the Runner Script

Create a wrapper script in `/usr/local/bin` to make it available system-wide:

```bash
sudo tee /usr/local/bin/beatharvest > /dev/null << 'EOF'
#!/bin/bash
# Wrapper for BeatHarvest v2
exec ~/Developer/BeatHarvest/backend/beatharvest.sh "$@"
EOF

sudo chmod +x /usr/local/bin/beatharvest
```

### 3. Run It

**Sync all playlists:**
```bash
beatharvest                    # Sync all playlists with "xdj" in name
beatharvest sync               # Same as above (explicit)
```

**Download specific track/playlist:**
```bash
beatharvest download <spotify-url>                  # Download to one_offs/
beatharvest download <spotify-url> --dir <dirname>  # Download to custom directory
beatharvest dl <spotify-url>                        # Short alias
```

**Examples:**
```bash
# Sync mode - downloads all playlists
beatharvest

# Download a single track during a DJ set
beatharvest dl https://open.spotify.com/track/3n3Ppam7vgaVa1iaRUc9Lp

# Download to custom directory
beatharvest download https://open.spotify.com/playlist/... --dir crowd_requests
```

**Help:**
```bash
beatharvest --help
```

## How It Works

### Sync Mode
```
/usr/local/bin/beatharvest (wrapper)
    ↓
~/Developer/BeatHarvest/backend/beatharvest.sh
    ↓
docker-compose up --build
    ↓
Run downloadPlaylists.ts (mounted from local src/scripts/)
    ↓
- Authenticate with Spotify API
- Fetch user's playlists
- Filter by "xdj" in playlist name (case-insensitive)
- For each playlist:
  - Create directory: ~/Music/BeatHarvest/<playlist_name>/
  - Spawn spotdl with rate-limiting flags:
    - --threads 2 (limit parallelism)
    - --max-retries 5 (handle rate limits)
  - Download all tracks
  - Wait 10 seconds before next playlist
- Exit container
    ↓
docker-compose down
```

### Download Mode
```
/usr/local/bin/beatharvest download <url> [--dir <name>]
    ↓
~/Developer/BeatHarvest/backend/beatharvest.sh
    ↓
docker run spotdl <url> --output /downloads/<dirname>
    ↓
Downloads to ~/Music/BeatHarvest/<dirname>/
```

## Directory Structure

```
backend/
├── beatharvest.sh              # Main runner script (called by /usr/local/bin wrapper)
├── Dockerfile                  # Container definition with locked versions
├── docker-compose.yaml         # Container orchestration with volume mounts
├── package.json                # Node.js dependencies (all pinned)
├── tsconfig.json               # TypeScript configuration
├── .env                        # Your credentials (git-ignored)
├── .env_template               # Template for .env
└── src/
    └── scripts/
        └── downloadPlaylists.ts  # Main sync logic (mounted at runtime)
```

## Development

Since the source code is mounted (not copied), you can edit `src/scripts/downloadPlaylists.ts` locally and changes will be reflected on the next run without rebuilding the container.

**Mounted at runtime:**
- `./src` → `/app/src`
- `./tsconfig.json` → `/app/tsconfig.json`
- `./.env` → `/app/.env`

To rebuild the container (e.g., after updating dependencies):

```bash
cd ~/Developer/BeatHarvest/backend
docker-compose build
```

**Testing changes:**
```bash
# Edit the script
vim src/scripts/downloadPlaylists.ts

# Run immediately - no rebuild needed
beatharvest
```

## Customization

### Change Playlist Filter

Edit `src/scripts/downloadPlaylists.ts` and modify the filter logic:

```typescript
const downloadablePlaylists = userPlaylists.items.filter((playlist) => {
  return playlist.name.toUpperCase().includes("xdj".toUpperCase())
})
```

### Adjust Rate Limiting

Edit `src/scripts/downloadPlaylists.ts` to change the delay between playlists:

```typescript
// Change from 10 seconds to 5 seconds
await new Promise(resolve => setTimeout(resolve, 5000))
```

Or modify spotdl flags:
```typescript
const spotdl = spawn("/usr/local/bin/spotdl", [
  playlist.external_urls.spotify,
  "--threads", "1",           // More conservative (slower but safer)
  "--max-retries", "10"       // More retries
], { /* ... */ })
```

### Change Download Location

Edit `docker-compose.yaml` and update the volume mapping:

```yaml
volumes:
  - ~/Music/BeatHarvest:/downloads  # Change left side to your desired path
```

### Change Timezone

Edit `docker-compose.yaml`:

```yaml
environment:
  - TZ=America/Los_Angeles  # Change to your timezone
```

## Scheduling (Optional)

To run automatically, add to your macOS crontab:

```bash
# Edit crontab
crontab -e

# Add this line to run every day at 2 AM
0 2 * * * /usr/local/bin/beatharvest >> ~/beatharvest.log 2>&1
```

Or use launchd for a more Mac-native approach.

## Troubleshooting

### Rate Limiting / 429 Errors

If you're still hitting rate limits:

1. **Increase delay between playlists**: Edit `src/scripts/downloadPlaylists.ts` and change `10000` (10 seconds) to `20000` (20 seconds)

2. **Reduce parallelism**: Change `--threads 2` to `--threads 1` in the spotdl spawn call

3. **Wait before retrying**: If sync fails, wait 30 minutes before running again to let rate limits reset

### Python/spotdl version issues

Versions are already pinned (spotdl `4.4.3`, Python `3.11.2`). To update:

```dockerfile
# In Dockerfile, change:
RUN pip3 install spotdl==4.4.3 --break-system-packages
# To a newer version:
RUN pip3 install spotdl==4.5.0 --break-system-packages
```

Then rebuild:
```bash
docker-compose build --no-cache
```

### Container won't start

Check Docker Desktop is running and you have the latest image:

```bash
docker-compose down
docker-compose build --no-cache
docker-compose up
```

### Missing credentials error

Ensure your `.env` file exists and has valid Spotify API credentials.

## Changes from v1

### Removed
- ❌ Cron daemon running in container
- ❌ Express HTTP server (unused)
- ❌ PostgreSQL dependency (unused)
- ❌ Git clone from Dockerfile (now uses local code)
- ❌ Hardcoded credentials in Dockerfile

### Added
- ✅ Volume mounting for src, tsconfig.json, and .env
- ✅ Command-line interface with subcommands (sync, download/dl)
- ✅ One-off download mode for DJ sets
- ✅ Rate limiting (10-second delays between playlists)
- ✅ Locked dependency versions for reproducibility
- ✅ spotdl optimization flags (--threads 2, --max-retries 5)
- ✅ Wrapper script for system-wide invocation
- ✅ Input validation (URL format, directory names)
- ✅ Help command (--help)

### Improved
- ✅ Single-shot execution model (no persistent daemon)
- ✅ Better error handling and logging
- ✅ Simplified docker-compose orchestration

## Security Notes

- Credentials are stored in `.env` (git-ignored) and mounted at runtime
- No credentials baked into Docker image layers
- Container exits after each run (no persistent daemon)
- Read-only mounts for source code and .env

## License

ISC
