#!/usr/bin/env node
/**
 * YouTube Data API v3 uploader (zero-dependency, Node 18+).
 * Reads OAuth credentials from ~/.gemini/config/mcp_config.json so secrets
 * are never duplicated inside the repository.
 *
 * Example:
 *   node scripts/youtube-upload.mjs \
 *     --channel doodle-sapiens \
 *     --video "D:\\YouTube_Projects\\my-video\\raw_slideshow.mp4" \
 *     --thumbnail "D:\\YouTube_Projects\\my-video\\thumbnail.png" \
 *     --title "My Video Title" \
 *     --description-file "D:\\YouTube_Projects\\my-video\\description.txt" \
 *     --tags "doodle,explainer,science" \
 *     --privacy private \
 *     --dry-run
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CHANNEL_SERVER_MAP = {
  'doodle-sapiens': 'youtube-mcp-doodle-sapiens',
  'doodle sapiens': 'youtube-mcp-doodle-sapiens',
  'cortex-sketch': 'youtube-mcp-cortex-sketch',
  'cortex sketch': 'youtube-mcp-cortex-sketch',
  'cortexsketch': 'youtube-mcp-cortex-sketch',
};

const VALID_PRIVACY = new Set(['private', 'unlisted', 'public']);

const MIME_BY_EXT = {
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.mkv': 'video/x-matroska',
  '.webm': 'video/webm',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const key = token.slice(2);
    if (key === 'dry-run' || key === 'made-for-kids' || key === 'help') {
      args[key] = true;
      continue;
    }
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) {
      throw new Error(`Thiếu giá trị cho tham số --${key}`);
    }
    args[key] = next;
    i++;
  }
  return args;
}

function resolveMime(filePath, fallback) {
  const ext = path.extname(filePath).toLowerCase();
  return MIME_BY_EXT[ext] || fallback;
}

function loadCredentials(configPath, channelKey) {
  const normalized = channelKey.trim().toLowerCase();
  const serverName = CHANNEL_SERVER_MAP[normalized];
  if (!serverName) {
    throw new Error(
      `Kênh không hợp lệ: "${channelKey}". Hỗ trợ: doodle-sapiens, cortex-sketch.`
    );
  }
  if (!fs.existsSync(configPath)) {
    throw new Error(`Không tìm thấy file cấu hình MCP: ${configPath}`);
  }
  const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  const server = config?.mcpServers?.[serverName];
  if (!server?.env) {
    throw new Error(`Không tìm thấy mcpServers.${serverName}.env trong ${configPath}`);
  }
  const {
    GOOGLE_OAUTH_CLIENT_ID: clientId,
    GOOGLE_OAUTH_CLIENT_SECRET: clientSecret,
    GOOGLE_OAUTH_REFRESH_TOKEN: refreshToken,
  } = server.env;

  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error(
      `Thiếu OAuth credentials trong mcpServers.${serverName}.env (cần CLIENT_ID, CLIENT_SECRET, REFRESH_TOKEN).`
    );
  }
  return { serverName, clientId, clientSecret, refreshToken };
}

async function fetchAccessToken({ clientId, clientSecret, refreshToken }) {
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
    grant_type: 'refresh_token',
  });

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });

  const data = await res.json();
  if (!res.ok || !data.access_token) {
    throw new Error(
      `Không thể lấy access_token từ Google OAuth (${res.status}): ${data.error_description || data.error || 'unknown error'}`
    );
  }
  return {
    accessToken: data.access_token,
    scope: data.scope || '',
  };
}

async function uploadVideoResumable({
  accessToken,
  videoPath,
  title,
  description,
  tags,
  categoryId,
  privacyStatus,
  selfDeclaredMadeForKids,
}) {
  const stat = fs.statSync(videoPath);
  const contentType = resolveMime(videoPath, 'video/mp4');

  const metadata = {
    snippet: {
      title: title.slice(0, 100),
      description,
      tags,
      categoryId,
    },
    status: {
      privacyStatus,
      selfDeclaredMadeForKids,
    },
  };

  const initRes = await fetch(
    'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Length': String(stat.size),
        'X-Upload-Content-Type': contentType,
      },
      body: JSON.stringify(metadata),
    }
  );

  if (!initRes.ok) {
    const errText = await initRes.text();
    throw new Error(`Khởi tạo resumable upload thất bại (${initRes.status}): ${errText}`);
  }

  const uploadUrl = initRes.headers.get('location');
  if (!uploadUrl) {
    throw new Error('YouTube API không trả về header Location cho resumable upload.');
  }

  const videoBuffer = fs.readFileSync(videoPath);
  const uploadRes = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      'Content-Length': String(stat.size),
      'Content-Type': contentType,
    },
    body: videoBuffer,
  });

  const uploadData = await uploadRes.json();
  if (!uploadRes.ok || !uploadData.id) {
    throw new Error(
      `Upload video thất bại (${uploadRes.status}): ${JSON.stringify(uploadData)}`
    );
  }
  return uploadData;
}

async function uploadThumbnail({ accessToken, videoId, thumbnailPath }) {
  const contentType = resolveMime(thumbnailPath, 'image/png');
  const thumbBuffer = fs.readFileSync(thumbnailPath);

  const res = await fetch(
    `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(videoId)}`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': contentType,
        'Content-Length': String(thumbBuffer.length),
      },
      body: thumbBuffer,
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Upload thumbnail thất bại (${res.status}): ${errText}`);
  }
  return true;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(
      'Usage: node scripts/youtube-upload.mjs --channel <doodle-sapiens|cortex-sketch> --video <file> --title <text> [--description <text> | --description-file <file>] [--tags "a,b"] [--thumbnail <file>] [--privacy private|unlisted|public] [--category-id 27] [--made-for-kids] [--dry-run]'
    );
    return;
  }

  const channel = args.channel;
  const videoPath = args.video;
  const title = args.title;
  const privacyStatus = (args.privacy || 'private').toLowerCase();
  const categoryId = String(args['category-id'] || '27');
  const selfDeclaredMadeForKids = Boolean(args['made-for-kids']);
  const configPath =
    args.config || path.join(os.homedir(), '.gemini', 'config', 'mcp_config.json');

  if (!channel || !videoPath || !title) {
    throw new Error('Bắt buộc truyền đủ --channel, --video và --title.');
  }
  if (!VALID_PRIVACY.has(privacyStatus)) {
    throw new Error(`Giá trị --privacy không hợp lệ: ${privacyStatus}`);
  }
  if (!fs.existsSync(videoPath)) {
    throw new Error(`Không tìm thấy file video: ${videoPath}`);
  }

  let description = args.description || '';
  if (args['description-file']) {
    if (!fs.existsSync(args['description-file'])) {
      throw new Error(`Không tìm thấy file mô tả: ${args['description-file']}`);
    }
    description = fs.readFileSync(args['description-file'], 'utf8');
  }

  const thumbnailPath = args.thumbnail;
  if (thumbnailPath && !fs.existsSync(thumbnailPath)) {
    throw new Error(`Không tìm thấy file thumbnail: ${thumbnailPath}`);
  }

  const tags = (args.tags || '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);

  const creds = loadCredentials(configPath, channel);
  const { accessToken, scope } = await fetchAccessToken(creds);
  const scopeSet = new Set(scope.split(/\s+/).filter(Boolean));
  const hasUploadScope =
    scopeSet.has('https://www.googleapis.com/auth/youtube.upload') ||
    scopeSet.has('https://www.googleapis.com/auth/youtube') ||
    scopeSet.has('https://www.googleapis.com/auth/youtube.force-ssl');

  if (args['dry-run']) {
    console.log(
      JSON.stringify(
        {
          ok: true,
          dryRun: true,
          serverName: creds.serverName,
          videoPath,
          videoSizeBytes: fs.statSync(videoPath).size,
          thumbnailPath: thumbnailPath || null,
          title: title.slice(0, 100),
          descriptionLength: description.length,
          tagsCount: tags.length,
          privacyStatus,
          categoryId,
          hasUploadScope,
          scope,
        },
        null,
        2
      )
    );
    return;
  }

  const videoData = await uploadVideoResumable({
    accessToken,
    videoPath,
    title,
    description,
    tags,
    categoryId,
    privacyStatus,
    selfDeclaredMadeForKids,
  });

  let thumbnailUploaded = false;
  if (thumbnailPath) {
    thumbnailUploaded = await uploadThumbnail({
      accessToken,
      videoId: videoData.id,
      thumbnailPath,
    });
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        serverName: creds.serverName,
        videoId: videoData.id,
        url: `https://youtu.be/${videoData.id}`,
        studioUrl: `https://studio.youtube.com/video/${videoData.id}/edit`,
        privacyStatus: videoData.status?.privacyStatus || privacyStatus,
        thumbnailUploaded,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error(JSON.stringify({ ok: false, error: err.message }, null, 2));
  process.exit(1);
});
