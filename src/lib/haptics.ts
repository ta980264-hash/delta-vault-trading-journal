type HapticStyle = "light" | "medium" | "heavy" | "rigid" | "soft";
type HapticNotification = "error" | "success" | "warning";

type TelegramHapticFeedback = {
  impactOccurred?: (style: HapticStyle) => void;
  notificationOccurred?: (type: HapticNotification) => void;
  selectionChanged?: () => void;
};

type TelegramWindow = Window & {
  Telegram?: { WebApp?: { HapticFeedback?: TelegramHapticFeedback } };
};

// Telegram injects window.Telegram.WebApp itself when the app runs inside its in-app browser.
// Outside Telegram every helper is a guarded no-op, so there is no script or network cost.
function getHaptics(): TelegramHapticFeedback | null {
  if (typeof window === "undefined") return null;
  try {
    return (window as TelegramWindow).Telegram?.WebApp?.HapticFeedback ?? null;
  } catch {
    return null;
  }
}

function run(action: (api: TelegramHapticFeedback) => void) {
  const api = getHaptics();
  if (!api) return;
  try {
    action(api);
  } catch {
    // Haptics are best-effort; never let them interrupt a tap or a save.
  }
}

export function hapticTap() {
  run((api) => api.impactOccurred?.("light"));
}

export function hapticSelect() {
  run((api) => api.selectionChanged?.());
}

export function hapticSuccess() {
  run((api) => api.notificationOccurred?.("success"));
}

export function hapticError() {
  run((api) => api.notificationOccurred?.("error"));
}
