interface TurnstileRenderOptions {
  sitekey: string;
  action: string;
  theme?: "light" | "dark" | "auto";
  size?: "normal" | "flexible" | "compact";
  callback?: (token: string) => void;
  "expired-callback"?: () => void;
  "error-callback"?: () => void;
}

interface TurnstileApi {
  render: (container: HTMLElement, options: TurnstileRenderOptions) => string;
  reset: (widgetId?: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

export type TurnstileSurface = "signin" | "signup";

interface SurfaceState {
  containerId: string;
  action: string;
  widgetId: string | null;
  token: string;
  wanted: boolean;
}

export interface TurnstileManager {
  readonly enabled: boolean;
  ensureRendered: (surface: TurnstileSurface) => void;
  getToken: (surface: TurnstileSurface) => string;
  reset: (surface: TurnstileSurface) => void;
}

export function createTurnstileManager(sitekey: string): TurnstileManager {
  const trimmedKey = sitekey.trim();
  const enabled = trimmedKey.length > 0;

  const surfaces: Record<TurnstileSurface, SurfaceState> = {
    signin: {
      containerId: "turnstile-signin",
      action: "login",
      widgetId: null,
      token: "",
      wanted: false,
    },
    signup: {
      containerId: "turnstile-signup",
      action: "signup",
      widgetId: null,
      token: "",
      wanted: false,
    },
  };

  let pollTimer: number | null = null;

  function renderSurface(surface: TurnstileSurface): void {
    if (!enabled || !window.turnstile) return;
    const state = surfaces[surface];
    if (state.widgetId !== null) return;
    const container = document.getElementById(state.containerId);
    if (!container) return;

    state.widgetId = window.turnstile.render(container, {
      sitekey: trimmedKey,
      action: state.action,
      theme: "dark",
      size: "flexible",
      callback: (token: string) => {
        state.token = token;
      },
      "expired-callback": () => {
        state.token = "";
      },
      "error-callback": () => {
        state.token = "";
      },
    });
  }

  function startPolling(): void {
    if (pollTimer !== null || !enabled) return;
    let attempts = 0;
    pollTimer = window.setInterval(() => {
      attempts += 1;
      if (window.turnstile) {
        if (pollTimer !== null) {
          window.clearInterval(pollTimer);
          pollTimer = null;
        }
        (Object.keys(surfaces) as TurnstileSurface[]).forEach((surface) => {
          if (surfaces[surface].wanted) {
            renderSurface(surface);
          }
        });
      } else if (attempts >= 120 && pollTimer !== null) {
        window.clearInterval(pollTimer);
        pollTimer = null;
      }
    }, 100);
  }

  return {
    enabled,
    ensureRendered(surface: TurnstileSurface): void {
      if (!enabled) return;
      surfaces[surface].wanted = true;
      if (window.turnstile) {
        renderSurface(surface);
      } else {
        startPolling();
      }
    },
    getToken(surface: TurnstileSurface): string {
      return surfaces[surface].token;
    },
    reset(surface: TurnstileSurface): void {
      const state = surfaces[surface];
      state.token = "";
      if (state.widgetId !== null && window.turnstile) {
        window.turnstile.reset(state.widgetId);
      }
    },
  };
}
