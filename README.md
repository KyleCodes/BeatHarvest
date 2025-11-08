# BeatHarvest v2

Automated Spotify playlist downloader using spotdl. Simple, containerized, and runs on-demand.

## Overview

BeatHarvest v2 is a streamlined Docker-based tool that downloads Spotify playlists to your local machine. It filters playlists by name (looking for "xdj" by default) and uses spotdl to download high-quality audio files.

## Architecture

- **Docker container**: Runs Node.js + Python + spotdl in isolated environment
- **Volume mounts**: Source code and .env mounted at runtime (no rebuild needed for code changes)
- **Single-shot execution**: Runs once and exits (no cron daemon)
- **Local invocation**: Run via command-line script whenever you want

## Prerequisites

- Docker Desktop for Mac
- Spotify API credentials (client ID and secret)
- Your Spotify user ID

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

Create a symlink to make the script available system-wide:

```bash
sudo ln -sf ~/Developer/BeatHarvest/backend/beatharvest.sh /usr/local/bin/beatharvest
```

### 3. Run It

From anywhere on your system:

```bash
beatharvest
```

This will:
1. Start the Docker container
2. Download all playlists with "xdj" in the name
3. Save them to `~/Music/BeatHarvest/`
4. Clean up and exit

## How It Works

```
/usr/local/bin/beatharvest
    ↓
docker-compose up --build
    ↓
Run downloadPlaylists.ts (mounted from local src/)
    ↓
- Authenticate with Spotify API
- Fetch user's playlists
- Filter by "xdj" in playlist name
- For each playlist:
  - Create directory: ~/Music/BeatHarvest/<playlist_name>/
  - Spawn spotdl to download tracks
- Exit container
    ↓
docker-compose down
```

## Directory Structure

```
backend/
├── beatharvest.sh           # Runner script (symlinked to /usr/local/bin)
├── Dockerfile               # Container definition
├── docker-compose.yaml      # Container orchestration with volume mounts
├── package.json             # Node.js dependencies
├── tsconfig.json            # TypeScript configuration
├── .env                     # Your credentials (git-ignored)
├── .env_template            # Template for .env
└── src/
    └── downloadPlaylists.ts # Main download logic (mounted at runtime)
```

## Development

Since the source code is mounted (not copied), you can edit `src/downloadPlaylists.ts` locally and changes will be reflected on the next run without rebuilding the container.

To rebuild the container (e.g., after updating dependencies):

```bash
cd ~/Developer/BeatHarvest/backend
docker-compose build
```

## Customization

### Change Playlist Filter

Edit `src/downloadPlaylists.ts` and modify the filter logic:

```typescript
const downloadablePlaylists = userPlaylists.items.filter((playlist) => {
  return playlist.name.toUpperCase().includes("xdj".toUpperCase())
})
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

### Python/spotdl version issues

If spotdl fails, you may need to pin specific Python or spotdl versions in the Dockerfile:

```dockerfile
# Pin Python version
FROM node:20-bookworm-slim
RUN apt-get install -y python3.11 python3.11-pip

# Pin spotdl version
RUN pip3 install spotdl==4.2.0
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

- ❌ Removed: Cron daemon running in container
- ❌ Removed: Express HTTP server (unused)
- ❌ Removed: PostgreSQL dependency (unused)
- ❌ Removed: Git clone from Dockerfile (now uses local code)
- ❌ Removed: Hardcoded credentials in Dockerfile
- ✅ Added: Volume mounting for src and .env
- ✅ Added: Simple runner script for local invocation
- ✅ Added: docker-compose for easy orchestration
- ✅ Simplified: Single-shot execution model

## Security Notes

- Credentials are stored in `.env` (git-ignored) and mounted at runtime
- No credentials baked into Docker image layers
- Container exits after each run (no persistent daemon)
- Read-only mounts for source code and .env

## License

ISC
