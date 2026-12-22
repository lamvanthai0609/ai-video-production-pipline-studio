export interface IAppPortsConfig {
  client: number;
  main: number;
  tts: number;
  flowImage: {
    base: number;
    profile1: number;
    profile2: number;
  };
  image: number;
}

declare const __APP_PORTS__: IAppPortsConfig | undefined;

const DEFAULT_APP_PORTS: IAppPortsConfig = {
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

export const APP_PORTS: IAppPortsConfig =
  typeof __APP_PORTS__ !== 'undefined' && __APP_PORTS__ ? __APP_PORTS__ : DEFAULT_APP_PORTS;

export const API_BASE_URL: string =
  import.meta.env.VITE_API_URL || `http://localhost:${APP_PORTS.main}/api`;
