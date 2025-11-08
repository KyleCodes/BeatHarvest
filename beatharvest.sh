#!/bin/bash

# BeatHarvest v2 - Spotify Playlist Downloader Runner
# This script runs the BeatHarvest downloader in a Docker container

set -e

SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
MUSIC_DIR="$HOME/Music/BeatHarvest"

# Help text
show_help() {
  cat << EOF
🎵 BeatHarvest v2 - Spotify Playlist Downloader

Usage:
  beatharvest [sync]                      Sync all "xdj" playlists from Spotify
  beatharvest download <url> [--dir <name>]   Download playlist/track to directory
  beatharvest dl <url> [--dir <name>]     Alias for download
  beatharvest --help                      Show this help

Arguments:
  <url>        Spotify URL (playlist or track)
  --dir <name> Optional: Directory name (default: one_offs)

Examples:
  # Sync all playlists with "xdj" in the name
  beatharvest
  beatharvest sync

  # Download single track or playlist
  beatharvest download https://open.spotify.com/track/3n3Ppam7vgaVa1iaRUc9Lp
  beatharvest dl https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M

  # Download to custom directory
  beatharvest download https://open.spotify.com/track/... --dir crowd_requests

Output:
  All downloads are saved to: ~/Music/BeatHarvest/

EOF
  exit 0
}

# Validate Spotify URL
validate_url() {
  local url="$1"
  if [[ ! "$url" =~ ^https://open\.spotify\.com/(track|playlist|album)/ ]]; then
    echo "❌ Error: Invalid Spotify URL"
    echo "URL must start with: https://open.spotify.com/track/ or https://open.spotify.com/playlist/"
    exit 1
  fi
}

# Validate directory name
validate_dirname() {
  local dirname="$1"
  if [[ "$dirname" =~ [^a-zA-Z0-9_-] ]]; then
    echo "❌ Error: Invalid directory name: $dirname"
    echo "Directory name can only contain letters, numbers, underscores, and hyphens"
    exit 1
  fi
}

# Sync mode - download all playlists
sync_playlists() {
  echo "🎵 BeatHarvest - Syncing Spotify playlists..."
  echo "📁 Working directory: $SCRIPT_DIR"
  echo ""

  cd "$SCRIPT_DIR"

  # Check if .env file exists
  if [ ! -f .env ]; then
    echo "❌ Error: .env file not found"
    echo "Please create a .env file with your Spotify credentials"
    echo "See .env_template for reference"
    exit 1
  fi

  # Run docker-compose
  echo "🐳 Starting Docker container..."
  docker-compose up --build --abort-on-container-exit

  # Clean up
  echo ""
  echo "🧹 Cleaning up..."
  docker-compose down

  echo ""
  echo "✅ Sync complete! Check $MUSIC_DIR for your playlists"
}

# Download mode - download specific URL
download_url() {
  local url="$1"
  local dirname="${2:-one_offs}"

  validate_url "$url"
  validate_dirname "$dirname"

  echo "🎵 BeatHarvest - Downloading from Spotify..."
  echo "🔗 URL: $url"
  echo "📁 Directory: $MUSIC_DIR/$dirname"
  echo ""

  cd "$SCRIPT_DIR"

  # Create output directory
  mkdir -p "$MUSIC_DIR/$dirname"

  # Run spotdl in container
  echo "🐳 Starting download..."
  docker run --rm \
    -v "$MUSIC_DIR/$dirname:/downloads" \
    backend-downloader:latest \
    spotdl "$url" --output /downloads

  echo ""
  echo "✅ Download complete! Check $MUSIC_DIR/$dirname"
}

# Parse arguments
case "${1:-}" in
  --help|-h|help)
    show_help
    ;;
  sync|"")
    sync_playlists
    ;;
  download|dl)
    if [ -z "${2:-}" ]; then
      echo "❌ Error: URL required"
      echo "Usage: beatharvest download <url> [--dir <dirname>]"
      echo "Run 'beatharvest --help' for more information"
      exit 1
    fi

    url="$2"
    dirname="one_offs"

    # Check for --dir flag
    if [ "${3:-}" = "--dir" ]; then
      if [ -z "${4:-}" ]; then
        echo "❌ Error: Directory name required after --dir"
        exit 1
      fi
      dirname="$4"
    fi

    download_url "$url" "$dirname"
    ;;
  *)
    echo "❌ Error: Unknown command: $1"
    echo "Run 'beatharvest --help' for usage information"
    exit 1
    ;;
esac
