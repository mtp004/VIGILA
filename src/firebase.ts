// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";

// Your web app's Firebase configuration
const firebaseConfig = {
  apiKey: "AIzaSyA6buiwdevvpacx_uM2S_2SryQEdZCj-KQ",
  authDomain: "vigila-d6c82.firebaseapp.com",
  projectId: "vigila-d6c82",
  storageBucket: "vigila-d6c82.firebasestorage.app",
  messagingSenderId: "906620176597",
  appId: "1:906620176597:web:53888230d1e8f486553a5c",
  measurementId: "G-5B2FM0GFSQ"
};

// Initialize Firebase
// Firestore is set up in firestore.ts so the login page doesn't download it
const firebaseApp = initializeApp(firebaseConfig);
export const auth = getAuth(firebaseApp);