import { initializeApp, getApps, getApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyD5iJauytSmqerM-7hdB3ZPgFoqnuOJPwM",
  authDomain: "brahmani-dairy-sync-7adb5.firebaseapp.com",
  projectId: "brahmani-dairy-sync-7adb5",
  storageBucket: "brahmani-dairy-sync-7adb5.firebasestorage.app",
  messagingSenderId: "372541991075",
  appId: "1:372541991075:web:1ace881c70ad16bd847716"
};

export const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
