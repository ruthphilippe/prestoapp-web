import { initializeApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';

const firebaseConfig = {
  apiKey: 'AIzaSyDdAJMXK8e2vHdjCxt-ACNJoWmDwhjtC80',
  authDomain: 'prestoapp-bc6c0.firebaseapp.com',
  projectId: 'prestoapp-bc6c0',
  storageBucket: 'prestoapp-bc6c0.firebasestorage.app',
  messagingSenderId: '64506424884',
  appId: '1:64506424884:web:70d30aee5189be0b0b6461',
  measurementId: 'G-K89R8MLP9N',
};

export const isFirebaseConfigured = !firebaseConfig.apiKey.startsWith('REEMPLAZA');
export const firebaseApp = initializeApp(firebaseConfig);
export const db = getFirestore(firebaseApp);
export const storage = getStorage(firebaseApp);
