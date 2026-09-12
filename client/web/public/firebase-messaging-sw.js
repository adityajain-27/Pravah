// Runs in a separate service-worker thread — receives push events even
// when the console tab is backgrounded or closed. Must live in public/
// as a plain static file; Next.js does not bundle or transform it, so no
// imports from the app's TS code work here — config is duplicated below
// rather than shared.
//
// Values here are NOT secret (same as any Firebase web config shipped to
// the browser already) so hardcoding is fine — env vars aren't available
// inside a service worker file anyway.
importScripts("https://www.gstatic.com/firebasejs/12.19.0/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/12.19.0/firebase-messaging-compat.js");

firebase.initializeApp({
  apiKey: "REPLACE_WITH_FIREBASE_WEB_API_KEY",
  authDomain: "aditya-jain27.firebaseapp.com",
  projectId: "aditya-jain27",
  storageBucket: "aditya-jain27.firebasestorage.app",
  messagingSenderId: "REPLACE_WITH_MESSAGING_SENDER_ID",
  appId: "REPLACE_WITH_FIREBASE_WEB_APP_ID",
});

const messaging = firebase.messaging();

// Background handler — fires when the console tab isn't focused. The
// foreground case (tab open and active) is handled in-app instead, via
// onMessage() in pushNotifications.ts, since a duplicate OS notification
// on an already-visible tab is just noise.
messaging.onBackgroundMessage((payload) => {
  const title = payload.notification?.title || "PRAVAH Alert";
  const options = {
    body: payload.notification?.body || "A new disruption alert affects your zone.",
    icon: "/next.svg",
    data: payload.data,
  };
  self.registration.showNotification(title, options);
});
