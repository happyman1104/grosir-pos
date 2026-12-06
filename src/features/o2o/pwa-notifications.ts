"use client";

export type NotificationPermissionState =
  | "unsupported"
  | "default"
  | "granted"
  | "denied";

export function getBrowserNotificationPermission(): NotificationPermissionState {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  return window.Notification.permission;
}

export async function requestOrderNotificationPermission(params?: {
  orderNumber?: string;
}): Promise<NotificationPermissionState> {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }

  let permission = window.Notification.permission;
  if (permission === "default") {
    permission = await window.Notification.requestPermission();
  }

  // Jika browser mendukung PushManager & VAPID public key tersedia, daftarkan subscription
  if (
    permission === "granted" &&
    "serviceWorker" in navigator &&
    "PushManager" in window
  ) {
    try {
      const reg = await navigator.serviceWorker.ready;
      const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
      let sub = await reg.pushManager.getSubscription();
      if (!sub && vapidKey) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: vapidKey,
        });
      }
      if (sub) {
        const json = sub.toJSON();
        if (json.endpoint && json.keys?.p256dh && json.keys?.auth) {
          await fetch("/api/public/push-subscriptions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              endpoint: json.endpoint,
              p256dh: json.keys.p256dh,
              authKey: json.keys.auth,
              orderNumber: params?.orderNumber ?? null,
            }),
          });
        }
      }
    } catch {
      // Tetap lanjutkan dengan notifikasi PWA lokal via ServiceWorker.showNotification
    }
  }

  return permission;
}

export async function showPwaOrderNotification(params: {
  title: string;
  body: string;
  tag: string;
  url: string;
}): Promise<boolean> {
  if (
    typeof window === "undefined" ||
    !("Notification" in window) ||
    window.Notification.permission !== "granted"
  ) {
    return false;
  }

  try {
    if ("serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.ready;
      await reg.showNotification(params.title, {
        body: params.body,
        icon: "/icon.svg",
        badge: "/icon.svg",
        tag: params.tag,
        data: { url: params.url },
      });
      return true;
    }
  } catch {
    // Fallback ke Notification API standar
  }

  try {
    new window.Notification(params.title, {
      body: params.body,
      icon: "/icon.svg",
      tag: params.tag,
    });
    return true;
  } catch {
    return false;
  }
}
