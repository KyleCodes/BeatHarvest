FROM node:20.19.5-bookworm-slim

# Install system dependencies
RUN apt-get update && apt-get install -y \
  ffmpeg \
  python3 \
  python3-pip \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install spotdl (pinned version), then update yt-dlp to latest
# spotdl 4.4.3 bundles an outdated yt-dlp that YouTube Music rejects
RUN pip3 install spotdl==4.4.3 --break-system-packages \
  && pip3 install --upgrade yt-dlp --break-system-packages

# Copy package files and install Node dependencies
COPY package*.json ./
RUN npm install

# Source code and .env will be mounted at runtime
# No need to COPY them

# Run the download script
CMD ["npx", "ts-node", "src/scripts/downloadPlaylists.ts"]
