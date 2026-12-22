import fs from 'fs';
import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const DEFAULT_PORTS = {
  client: 5173,
  main: 8000,
  tts: 8100,
  flowImage: {
    base: 8200,
    profile1: 8201,
    profile2: 8202,
  },
  image: 8300,
};

function loadPorts() {
  const portsFile = path.resolve(__dirname, '../ports.json');
  try {
    if (fs.existsSync(portsFile)) {
      const raw = JSON.parse(fs.readFileSync(portsFile, 'utf-8'));
      return {
        client: Number(raw?.client) || DEFAULT_PORTS.client,
        main: Number(raw?.main) || DEFAULT_PORTS.main,
        tts: Number(raw?.tts) || DEFAULT_PORTS.tts,
        flowImage: {
          base: Number(raw?.flowImage?.base) || DEFAULT_PORTS.flowImage.base,
          profile1: Number(raw?.flowImage?.profile1) || DEFAULT_PORTS.flowImage.profile1,
          profile2: Number(raw?.flowImage?.profile2) || DEFAULT_PORTS.flowImage.profile2,
        },
        image: Number(raw?.image) || DEFAULT_PORTS.image,
      };
    }
  } catch {
    // Fallback to defaults
  }
  return DEFAULT_PORTS;
}

const PORTS = loadPorts();

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  define: {
    __APP_PORTS__: JSON.stringify(PORTS),
  },
  server: {
    port: PORTS.client,
    host: true,
    proxy: {
      '/api': {
        target: `http://localhost:${PORTS.main}`,
        changeOrigin: true,
      },
    },
  },
});
