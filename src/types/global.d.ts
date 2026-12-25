export {};

declare global {
  interface ZaraDesktopBridge {
    isElectron: boolean;
    toggleOverDisplay: () => Promise<boolean>;
    setOverDisplayVisible: (visible: boolean) => Promise<boolean>;
    isOverDisplayOpen: () => Promise<boolean>;
    openMainWindow: () => void;
    moveOverDisplayBy: (dx: number, dy: number) => void;
    onOverDisplayChanged: (callback: (isOpen: boolean) => void) => () => void;
    getVoiceHotkey?: () => Promise<string>;
    setVoiceHotkey?: (accelerator: string) => Promise<{ ok: boolean; accelerator?: string; error?: string }>;
    onGlobalHotkey?: (callback: (accelerator: string) => void) => () => void;
    onEmergencyStop?: (callback: () => void) => () => void;
  }

  interface Window {
    zaraDesktop?: ZaraDesktopBridge;
  }
}
