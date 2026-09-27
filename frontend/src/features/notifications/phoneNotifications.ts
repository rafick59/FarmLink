import { getPushPublicKey, removePushSubscription, savePushSubscription } from "../../api/notificationsApi";

const FLAG = "farmpulse.phoneNotifications";

export type PhoneSupport = {
  /** The browser can show notifications (needs HTTPS or localhost). */
  notifications: boolean;
  /** It can also receive them with the app closed (service worker + push). */
  push: boolean;
};

export function phoneSupport(): PhoneSupport {
  const secure = typeof window !== "undefined" && window.isSecureContext;
  const notifications = secure && "Notification" in window;
  return { notifications, push: notifications && "serviceWorker" in navigator && "PushManager" in window };
}

export function phoneNotificationsOn(): boolean {
  try {
    return phoneSupport().notifications && Notification.permission === "granted" && window.localStorage.getItem(FLAG) === "on";
  } catch {
    return false;
  }
}

function remember(on: boolean) {
  try {
    if (on) window.localStorage.setItem(FLAG, "on");
    else window.localStorage.removeItem(FLAG);
  } catch {
    // Private browsing: the choice lasts for this visit only.
  }
}

/** Installable app and offline shell; also what shows notifications on Android. */
export function registerServiceWorker(): void {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator) || !window.isSecureContext) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  });
}

function keyBytes(base64url: string): ArrayBuffer {
  const padded = `${base64url}${"=".repeat((4 - (base64url.length % 4)) % 4)}`.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0)).buffer;
}

async function currentSubscription(): Promise<PushSubscription | null> {
  if (!phoneSupport().push) return null;
  const registration = await navigator.serviceWorker.getRegistration();
  return registration ? registration.pushManager.getSubscription() : null;
}

/** Subscribe this device to Web Push when the server allows it; false when it does not. */
async function subscribePush(language: string): Promise<boolean> {
  if (!phoneSupport().push) return false;
  const key = await getPushPublicKey();
  if (!key) return false;
  const registration = await navigator.serviceWorker.ready;
  const subscription =
    (await registration.pushManager.getSubscription()) ??
    (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) }));
  await savePushSubscription(subscription.toJSON(), language);
  return true;
}

export type EnableResult = { permission: NotificationPermission; push: boolean };

/** Asks the phone's permission, then subscribes to push if the server offers it. */
export async function enablePhoneNotifications(language: string): Promise<EnableResult> {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return { permission, push: false };
  remember(true);
  let push = false;
  try {
    push = await subscribePush(language);
  } catch {
    push = false; // no Internet or push service refused: notifications while the app is open
  }
  return { permission, push };
}

export async function disablePhoneNotifications(): Promise<void> {
  remember(false);
  await forgetPushSubscription();
}

/** At sign-out: this phone stops receiving the notifications of the person leaving. */
export async function forgetPushSubscription(): Promise<void> {
  try {
    const subscription = await currentSubscription();
    if (!subscription) return;
    await removePushSubscription(subscription.endpoint).catch(() => undefined);
    await subscription.unsubscribe();
  } catch {
    // Nothing to forget.
  }
}

/** On each start: the subscription follows the person signed in and their language. */
export async function syncPushSubscription(language: string): Promise<boolean> {
  if (!phoneNotificationsOn()) return false;
  try {
    return await subscribePush(language);
  } catch {
    return false;
  }
}

export async function hasPushSubscription(): Promise<boolean> {
  try {
    return Boolean(await currentSubscription());
  } catch {
    return false;
  }
}

/**
 * A notification on the phone while the app is open but hidden (another app on top),
 * without Internet: it comes from the farm server's live events.
 * Same tag as the push, so the phone never shows it twice.
 */
export async function showPhoneNotification(title: string, body: string, tag: string, link: string | null): Promise<void> {
  if (!phoneNotificationsOn() || document.visibilityState === "visible") return;
  const options: NotificationOptions = { body, tag, icon: "/icons/icon-192.png", data: { link: link ?? "/" } };
  try {
    const registration = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
    if (registration) await registration.showNotification(title, options);
    else new Notification(title, options);
  } catch {
    // The bell still has it.
  }
}
