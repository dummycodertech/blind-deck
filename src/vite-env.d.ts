/// <reference types="vite/client" />

// >>> VITE ENV TYPING
interface ImportMetaEnv {
  readonly VITE_ROOM_SERVER_URL?: string;
  readonly VITE_ROOM_TRANSPORT?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
