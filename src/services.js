import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { db, isFirebaseConfigured, storage } from './firebase';

export async function loadClients() {
  if (!isFirebaseConfigured) return null;
  const snapshot = await getDocs(collection(db, 'clients'));
  return snapshot.docs.map((clientDoc) => ({ id: clientDoc.id, ...clientDoc.data() }));
}

export async function findClientByCedula(cedula) {
  if (!isFirebaseConfigured || !cedula) return null;
  const snapshot = await getDoc(doc(db, 'clients', cedula));
  return snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null;
}

export async function upsertClient(cedula, clientData) {
  if (!isFirebaseConfigured) return { cedula, ...clientData };
  await setDoc(
    doc(db, 'clients', cedula),
    {
      ...clientData,
      cedula,
      updatedAt: serverTimestamp(),
      createdAt: clientData.createdAt || serverTimestamp(),
    },
    { merge: true },
  );
  return { cedula, ...clientData };
}

export async function deleteClient(cedula) {
  if (!isFirebaseConfigured || !cedula) return;
  await deleteDoc(doc(db, 'clients', cedula));
}

export async function createClientPassword(cedula, password, clientData) {
  if (!isFirebaseConfigured) return { cedula, ...clientData, passwordCreated: true };
  await setDoc(
    doc(db, 'clients', cedula),
    {
      ...clientData,
      cedula,
      password,
      passwordCreated: true,
      updatedAt: serverTimestamp(),
      createdAt: clientData?.createdAt || serverTimestamp(),
    },
    { merge: true },
  );
  return { cedula, ...clientData, passwordCreated: true };
}

export async function validateClientLogin(cedula, password) {
  const client = await findClientByCedula(cedula);
  if (!client || client.password !== password) return null;
  return client;
}

export async function loadPayments() {
  if (!isFirebaseConfigured) return null;
  const snapshot = await getDocs(query(collection(db, 'payments'), orderBy('createdAt', 'desc')));
  return snapshot.docs.map((paymentDoc) => ({ id: paymentDoc.id, ...paymentDoc.data() }));
}

export async function createPayment(payment) {
  if (!isFirebaseConfigured) return payment;
  const payload = { ...payment, createdAt: serverTimestamp(), updatedAt: serverTimestamp() };
  const paymentRef = await addDoc(collection(db, 'payments'), payload);
  return { ...payment, id: paymentRef.id };
}

export async function updatePayment(paymentId, paymentData) {
  if (!isFirebaseConfigured || !paymentId) return paymentData;
  await updateDoc(doc(db, 'payments', paymentId), {
    ...paymentData,
    updatedAt: serverTimestamp(),
  });
  return { id: paymentId, ...paymentData };
}

export async function uploadReceiptImage(file, paymentId) {
  if (!isFirebaseConfigured || !file) return null;
  const receiptRef = ref(storage, `receipts/${paymentId}-${file.name || 'comprobante'}`);
  await uploadBytes(receiptRef, file);
  return getDownloadURL(receiptRef);
}

export function listenToConversation(conversationId, onMessages) {
  if (!isFirebaseConfigured || !conversationId) return () => {};
  const messagesRef = collection(db, 'conversations', conversationId, 'messages');
  const messagesQuery = query(messagesRef, orderBy('createdAt', 'asc'));
  return onSnapshot(
    messagesQuery,
    (snapshot) => {
      onMessages(snapshot.docs.map((messageDoc) => ({ id: messageDoc.id, ...messageDoc.data() })));
    },
    () => {},
  );
}

export async function sendChatMessage(conversationId, message) {
  if (!isFirebaseConfigured) return message;
  await setDoc(
    doc(db, 'conversations', conversationId),
    {
      last: message.text,
      lastAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );
  const messageRef = await addDoc(collection(db, 'conversations', conversationId, 'messages'), {
    ...message,
    createdAt: serverTimestamp(),
  });
  return { ...message, id: messageRef.id };
}
