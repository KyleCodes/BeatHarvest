# BeatHarvest v2 - Context for Claude

## Project Overview

BeatHarvest v2 is a **local-only** Spotify playlist downloader that runs on the user's MacBook. It downloads playlists to `~/Music/BeatHarvest/` using Docker + docker-compose.

**Key principle**: Simplified from v1's distributable app to a personal tool with easy volume mounting for development.

## Architecture Decisions

### Docker Strategy
- **Volume mounting over COPY**: Source code (`src/`), `tsconfig.json`, and `.env` are mounted at runtime
- **Why**: Enables instant code changes without rebuilding the container
- **Single-shot execution**: Container runs once and exits (no persistent daemon like v1's cron)
- **Command pattern**: `beatharvest.sh` → `docker-compose up --abort-on-container-exit` → `docker-compose down`

### What Was Removed from v1
- ❌ Cron daemon running in container
- ❌ Express HTTP server (unused)
- ❌ PostgreSQL dependency (unused)
- ❌ Git clone from Dockerfile (now uses local code)
- ❌ Hardcoded credentials in Dockerfile (security issue)

### What Was Added in v2
- ✅ Volume mounting for src, tsconfig.json, and .env
- ✅ CLI with subcommands: `sync`, `download`/`dl`
- ✅ One-off download mode for DJ sets
- ✅ Rate limiting (archive + delays + retries)
- ✅ Locked dependency versions
- ✅ Wrapper script at `/usr/local/bin/beatharvest`

## Version Locking

All versions are pinned for reproducibility:

```
Node.js: 20.19.5 (bookworm-slim)
Python: 3.11.2 (Debian default)
spotdl: 4.4.3
npm packages: All exact versions (no ^ or ~)
```

**Why locked**: User wanted deterministic builds to avoid dependency drift.

## Rate Limiting Strategy

### The Problem
Spotify API aggressively rate limits (429 errors). spotdl queries metadata for every song even if file exists.

### Solution Evolution
1. **Initial**: No delays, default threading → 429 errors
2. **Round 1**: Added 10s delays + `--threads 2` + `--max-retries 5` → Still 429 errors
3. **Final**: Archive + 20s delays + `--max-retries 10`

### Current spotdl Configuration

```typescript
const spotdl = spawn("/usr/local/bin/spotdl", [
  playlist.external_urls.spotify,
  "--threads", "2",                    // Limit parallel downloads to reduce API load
  "--max-retries", "10",               // More retries for rate-limited requests
  "--archive", "/downloads/.spotdl_archive"  // Track downloaded songs to avoid re-querying
], {
  cwd: playlistDir,
  stdio: ["inherit", "pipe", "pipe"],
})
```

**Archive file**: `/downloads/.spotdl_archive` (persists across runs, prevents API calls for already-downloaded songs)

**Delays**: 20 seconds between playlists (lines 92-93, 100-101 in downloadPlaylists.ts)

### If Rate Limiting Persists

Potential adjustments (in order of preference):
1. Increase delays: 20s → 30s or 60s
2. Reduce threads: `--threads 2` → `--threads 1`
3. Check spotdl docs for additional rate limiting flags
4. Consider splitting large playlists across multiple runs

## CLI Design

### Commands
```bash
beatharvest                              # Sync all "xdj" playlists
beatharvest sync                         # Same as above (explicit)
beatharvest download <url>               # Download to one_offs/
beatharvest download <url> --dir <name>  # Download to custom directory
beatharvest dl <url>                     # Short alias
beatharvest --help                       # Show help
```

### Script Flow
```
/usr/local/bin/beatharvest (wrapper - actual file, not symlink)
    ↓
~/Developer/BeatHarvest/backend/beatharvest.sh
    ↓
[sync mode] docker-compose up --build --abort-on-container-exit
[download mode] docker run --rm ... spotdl <url>
```

### Validation
- URLs must match: `https://open.spotify.com/(track|playlist|album)/`
- Directory names: `[a-zA-Z0-9_-]` only

## File Structure

```
backend/
├── beatharvest.sh              # Main runner (called by /usr/local/bin wrapper)
├── Dockerfile                  # Container definition (locked versions)
├── docker-compose.yaml         # Volume mounts + orchestration
├── package.json                # Node deps (all pinned)
├── tsconfig.json               # TypeScript config (mounted)
├── .env                        # Spotify credentials (mounted, git-ignored)
├── .env_template               # Template for .env
├── claude.md                   # This file
└── src/
    └── scripts/
        └── downloadPlaylists.ts  # Main sync logic (mounted, no rebuild needed)
```

## Environment Variables

Required in `.env`:
```
SPOTIFY_API_CLIENT_ID=...
SPOTIFY_API_CLIENT_SECRET=...
SPOTIFY_USER_ID=...
```

**Validation**: TypeScript checks these on startup (lines 10-16 in downloadPlaylists.ts) and exits with error if missing.

## Common Issues & Fixes

### "Cannot find module" errors
- **Cause**: Dockerfile CMD path wrong or volume mount missing
- **Fix**: Ensure CMD points to `src/scripts/downloadPlaylists.ts` and src/ is mounted

### "Unknown file extension .ts"
- **Cause**: tsconfig.json not mounted
- **Fix**: Check docker-compose.yaml has `./tsconfig.json:/app/tsconfig.json:ro`

### TypeScript strict mode errors
- **Cause**: `process.env.FOO` can be undefined
- **Fix**: Use validation loop + `!` assertion operator (lines 10-16, 32-34, 38)

### Rate limiting (429 errors)
- **Cause**: Too many API calls, too fast
- **Fix**: Archive + delays + retries (see Rate Limiting Strategy above)

## Development Workflow

### Making Code Changes
```bash
# 1. Edit the script
vim src/scripts/downloadPlaylists.ts

# 2. Run immediately - no rebuild needed (src/ is mounted)
beatharvest
```

### Changing Dependencies
```bash
# 1. Edit package.json
vim package.json

# 2. Rebuild container
docker-compose build --no-cache

# 3. Test
beatharvest
```

### Testing Download Mode
```bash
# Test with a single track
beatharvest dl https://open.spotify.com/track/3n3Ppam7vgaVa1iaRUc9Lp

# Check output
ls ~/Music/BeatHarvest/one_offs/
```

## Useful Documentation

### spotdl
- **GitHub**: https://github.com/spotDL/spotify-downloader
- **Docs**: https://spotdl.readthedocs.io/en/latest/
- **CLI Reference**: https://spotdl.readthedocs.io/en/latest/usage/
- **Archive flag**: https://spotdl.readthedocs.io/en/latest/usage/#archive

### Spotify API
- **Web API Reference**: https://developer.spotify.com/documentation/web-api
- **Rate Limits**: https://developer.spotify.com/documentation/web-api/guides/rate-limits/
- **SDK (TypeScript)**: https://github.com/spotify/spotify-web-api-ts-sdk

### Docker
- **Compose file reference**: https://docs.docker.com/compose/compose-file/
- **Volume mounting**: https://docs.docker.com/storage/volumes/

### Node.js / TypeScript
- **ts-node**: https://typestrong.org/ts-node/
- **dotenv**: https://github.com/motdotla/dotenv
- **child_process.spawn**: https://nodejs.org/api/child_process.html#child_processspawncommand-args-options

## Debugging Commands

```bash
# Check if .env exists and has credentials
cat backend/.env

# Verify Docker image is up to date
cd backend && docker-compose build

# Run with verbose output
cd backend && docker-compose up

# Check what's in the archive
cat ~/Music/BeatHarvest/.spotdl_archive

# List running containers
docker ps

# Check container logs
docker logs beatharvest-downloader

# Shell into container for debugging
docker run -it --rm \
  -v ~/Music/BeatHarvest:/downloads \
  -v ./src:/app/src:ro \
  -v ./tsconfig.json:/app/tsconfig.json:ro \
  -v ./.env:/app/.env:ro \
  backend-downloader:latest \
  /bin/bash
```

## Future Improvements (Not Implemented)

Potential enhancements if needed:
- [ ] Progress bars for downloads
- [ ] Parallel playlist downloads (with rate limit awareness)
- [ ] Web UI for browsing downloaded music
- [ ] Metadata tagging (artist, album, year)
- [ ] Integration with DJ software (Rekordbox, Serato)
- [ ] Automatic playlist sync on schedule (macOS launchd)
- [ ] Diff mode (show what would be downloaded without downloading)

## Testing Strategy

When making changes, test both modes:

```bash
# 1. Sync mode (downloads "xdj" playlists)
beatharvest sync

# 2. Download mode with default directory
beatharvest dl https://open.spotify.com/track/...

# 3. Download mode with custom directory
beatharvest download https://open.spotify.com/playlist/... --dir test

# 4. Verify files exist
ls ~/Music/BeatHarvest/
```

## Git Workflow

Current branch: `v2` (was created from `main`)

```bash
# Check current status
git status

# View recent changes
git log --oneline -10

# See what changed from main
git diff main...v2
```

## Key Decisions & Rationale

### Why Docker?
- User originally built v1 with Docker for distribution
- v2 keeps Docker for: dependency isolation, reproducible environment, spotdl + ffmpeg + python all in one place
- Volume mounts make it feel more like local development

### Why Not a Native macOS App?
- Python/ffmpeg/spotdl dependencies are easier in Docker
- User already familiar with Docker workflow
- One `docker-compose build` sets up entire environment

### Why Two Modes (sync vs download)?
- **Sync**: Batch download all playlists (nightly/weekly maintenance)
- **Download**: Emergency "crowd requested this song" during DJ set
- Different use cases, different urgency levels

### Why Archive File?
- spotdl was querying Spotify API metadata for *every song* on *every run*
- Archive file tracks what's been downloaded → no API call needed
- Persists in `/downloads/.spotdl_archive` (same volume as music files)
- Dramatically reduces API load on subsequent syncs

### Why 20-Second Delays?
- 10 seconds wasn't enough (still hit 429 errors)
- 20 seconds is conservative but safe
- User can adjust in downloadPlaylists.ts:92-93, 100-101 if needed

### Why "xdj" Filter?
- User has many Spotify playlists but only wants to download DJ playlists
- All DJ playlists are named with "xdj" somewhere in the name
- Case-insensitive filter: `playlist.name.toUpperCase().includes("XDJ".toUpperCase())`
- Change this filter in downloadPlaylists.ts:40 if criteria changes

## Contact Points with External Systems

### Spotify API
- **Entry point**: `SpotifyApi.withClientCredentials()` (downloadPlaylists.ts:31-35)
- **Scopes**: Defined in downloadPlaylists.ts:18-27 (user-read-*, playlist-read-*)
- **API calls**: `api.playlists.getUsersPlaylists(userId)` (line 38)

### spotdl
- **Entry point**: `spawn("/usr/local/bin/spotdl", ...)` (downloadPlaylists.ts:58-66)
- **Input**: Spotify playlist URL
- **Output**: Downloaded MP3 files + `.spotdl_archive` file

### Filesystem
- **Downloads**: `~/Music/BeatHarvest/` (mapped to `/downloads` in container)
- **Archive**: `~/Music/BeatHarvest/.spotdl_archive`
- **Code**: `~/Developer/BeatHarvest/backend/src/` (mapped to `/app/src` in container)

## Troubleshooting Checklist

If beatharvest fails:

1. **Check Docker is running**: `docker ps` should work
2. **Check .env exists**: `ls -la backend/.env`
3. **Check credentials are valid**: Try Spotify API manually
4. **Check image is built**: `docker images | grep backend-downloader`
5. **Check volumes are mounted**: `docker-compose config` shows volume mappings
6. **Check for 429 errors**: Look for "rate limit" in output
7. **Check archive file**: `cat ~/Music/BeatHarvest/.spotdl_archive`
8. **Check disk space**: `df -h ~/Music/BeatHarvest`

## Notes for Future Claude Sessions

- User prefers **interactive** development style (ask before big changes)
- User wants **no symlinks** (actual wrapper file at `/usr/local/bin/beatharvest`)
- User values **version locking** (reproducibility > latest versions)
- When rate limiting fails, user is open to **conservative** solutions (longer delays, more retries)
- README.md accuracy is important (review after major changes)
- git commit messages follow style: `[feat]`, `[fix]`, `[chore]` prefixes
