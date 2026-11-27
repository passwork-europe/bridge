/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** `yandex` makes a build whose location cards open Yandex Maps; anything else opens Google Maps. */
  readonly VITE_MAP_PROVIDER?: string;
  readonly VITE_OFFLINE_CHAT?: string;
}
