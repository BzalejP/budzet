// Firebase: login, the household, and live data.
import { initializeApp } from 'firebase/app';
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  sendEmailVerification, sendPasswordResetEmail, signOut, setPersistence, browserLocalPersistence
} from 'firebase/auth';
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, collection, doc, query, where,
  onSnapshot, addDoc, setDoc, updateDoc, deleteDoc, getDocs, serverTimestamp, increment, arrayUnion, arrayRemove, writeBatch
} from 'firebase/firestore';

const firebaseConfig = {
  apiKey: 'AIzaSyC0i0r4PKiJJSTQsQAhZsDP3QcxZOFxEII',
  authDomain: 'budzetownik-6f9d2.firebaseapp.com',
  projectId: 'budzetownik-6f9d2',
  storageBucket: 'budzetownik-6f9d2.firebasestorage.app',
  messagingSenderId: '671010386596',
  appId: '1:671010386596:web:133ab20406606fddecec31'
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
auth.languageCode = 'pl';
setPersistence(auth, browserLocalPersistence).catch(() => {});

let db;
try {
  db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
} catch {
  db = initializeFirestore(app, {});
}

export const emailOf = (u) => (u?.email || '').trim().toLowerCase();

// ---- auth -------------------------------------------------------------
export const onUser = (cb) => onAuthStateChanged(auth, cb);
export const login = (email, pw) => signInWithEmailAndPassword(auth, email.trim(), pw);
export async function register(email, pw) {
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), pw);
  await sendEmailVerification(cred.user);
  return cred.user;
}
export const resendVerification = () => sendEmailVerification(auth.currentUser);
export const resetPassword = (email) => sendPasswordResetEmail(auth, email.trim());
export const logout = () => signOut(auth);
/** After the person clicks the link in the email: refresh so the database sees the verified address. */
export async function refreshVerified() {
  await auth.currentUser.reload();
  if (auth.currentUser.emailVerified) await auth.currentUser.getIdToken(true);
  return auth.currentUser.emailVerified;
}

/** Translate Firebase error codes into Polish messages. */
export function authError(e) {
  const c = e?.code || '';
  if (c.includes('invalid-credential') || c.includes('wrong-password') || c.includes('user-not-found')) return 'Nieprawidłowy email lub hasło.';
  if (c.includes('email-already-in-use')) return 'To konto już istnieje. Zaloguj się.';
  if (c.includes('weak-password')) return 'Hasło musi mieć co najmniej 6 znaków.';
  if (c.includes('invalid-email')) return 'Nieprawidłowy adres email.';
  if (c.includes('too-many-requests')) return 'Zbyt wiele prób. Spróbuj za kilka minut.';
  if (c.includes('network')) return 'Brak połączenia z internetem.';
  if (c.includes('permission-denied')) return 'Brak dostępu. Sprawdź, czy Twój email jest potwierdzony.';
  if (c.includes('operation-not-allowed')) return 'Logowanie emailem jest wyłączone w Firebase (Authentication → Sign-in method → Email/Password).';
  if (c.includes('unauthorized-domain')) return 'Ten adres nie jest dozwolony w Firebase (Authentication → Settings → Authorized domains).';
  if (c.includes('api-key') || c.includes('app-not-authorized')) return 'Klucz Firebase jest odrzucany. Sprawdź ograniczenia klucza API.';
  // Show the technical code so problems can be diagnosed.
  return `Coś poszło nie tak (${c || e?.message || 'nieznany błąd'}). Spróbuj ponownie.`;
}

// ---- households -------------------------------------------------------
export function watchHouseholds(email, cb, onErr) {
  return onSnapshot(query(collection(db, 'households'), where('members', 'array-contains', email)),
    (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), onErr);
}
export function createHousehold(email, name) {
  return addDoc(collection(db, 'households'), { name: name.trim() || 'Nasz dom', members: [email], limits: {}, createdAt: serverTimestamp() });
}
export const addMember = (hid, email) => updateDoc(doc(db, 'households', hid), { members: arrayUnion(email.trim().toLowerCase()) });
export const removeMember = (hid, email) => updateDoc(doc(db, 'households', hid), { members: arrayRemove(email) });
export const setLimit = (hid, cat, value) => updateDoc(doc(db, 'households', hid), { [`limits.${cat}`]: value > 0 ? value : 0 });
export const renameHousehold = (hid, name) => updateDoc(doc(db, 'households', hid), { name });

// ---- live collections ---------------------------------------------------
const col = (hid, name) => collection(db, 'households', hid, name);
const list = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));

/** Subscribe to everything a household shows; returns one function that stops all listeners. */
export function watchHousehold(hid, ym, on, onErr) {
  const subs = [
    onSnapshot(query(col(hid, 'entries'), where('month', '==', ym)), (s) => on('entries', list(s)), onErr),
    onSnapshot(query(col(hid, 'payments'), where('month', '==', ym)), (s) => on('payments', list(s)), onErr),
    onSnapshot(query(col(hid, 'entries'), where('currency', 'in', ['DKK', 'EUR'])), (s) => on('foreign', list(s)), onErr),
    onSnapshot(col(hid, 'fixed'), (s) => on('fixed', list(s)), onErr),
    onSnapshot(col(hid, 'goals'), (s) => on('goals', list(s)), onErr),
    onSnapshot(col(hid, 'yearly'), (s) => on('yearly', list(s)), onErr),
    onSnapshot(col(hid, 'sources'), (s) => on('sources', list(s)), onErr),
    onSnapshot(col(hid, 'yearlyPays'), (s) => on('yearlyPays', list(s)), onErr)
  ];
  return () => subs.forEach((u) => u());
}

/** One-off read of a past month (for month comparisons). */
export async function monthData(hid, ym) {
  const [e, p] = await Promise.all([
    getDocs(query(col(hid, 'entries'), where('month', '==', ym))),
    getDocs(query(col(hid, 'payments'), where('month', '==', ym)))
  ]);
  return { entries: list(e), payments: list(p) };
}
export async function allData(hid) {
  const [e, p, y] = await Promise.all([getDocs(col(hid, 'entries')), getDocs(col(hid, 'payments')), getDocs(col(hid, 'yearlyPays'))]);
  return { entries: list(e), payments: list(p), yearlyPays: list(y) };
}

// ---- writes -------------------------------------------------------------
export const addEntry = (hid, data) => addDoc(col(hid, 'entries'), { ...data, createdAt: serverTimestamp() });
export const setEntry = (hid, id, data) => setDoc(doc(db, 'households', hid, 'entries', id), { ...data, createdAt: serverTimestamp() }, { merge: true });
export const updateEntry = (hid, id, data) => updateDoc(doc(db, 'households', hid, 'entries', id), data);
export const deleteEntry = (hid, id) => deleteDoc(doc(db, 'households', hid, 'entries', id));

export const saveItem = (hid, kind, id, data) => (id ? updateDoc(doc(db, 'households', hid, kind, id), data) : addDoc(col(hid, kind), { ...data, createdAt: serverTimestamp() }));
export const deleteItem = (hid, kind, id) => deleteDoc(doc(db, 'households', hid, kind, id));

/** Tick off a fixed payment; a savings transfer also adds to its goal; a yearly set-aside is stored on its own. */
export async function markPaid(hid, ym, line, amount, by) {
  const paidAt = new Date().toISOString().slice(0, 10);
  if (line.kind === 'yearly') {
    return setDoc(doc(db, 'households', hid, 'yearlyPays', `${ym}_${line.yearlyId}`), { month: ym, yearlyId: line.yearlyId, amount, by, paidAt });
  }
  const b = writeBatch(db);
  b.set(doc(db, 'households', hid, 'payments', `${ym}_${line.id}`), { month: ym, fixedId: line.id, amount, by, paidAt: new Date().toISOString().slice(0, 10), goalId: line.goalId || null });
  if (line.goalId) b.update(doc(db, 'households', hid, 'goals', line.goalId), { saved: increment(amount) });
  await b.commit();
}
export async function unmarkPaid(hid, ym, line) {
  if (line.kind === 'yearly') return deleteDoc(doc(db, 'households', hid, 'yearlyPays', `${ym}_${line.yearlyId}`));
  const b = writeBatch(db);
  b.delete(doc(db, 'households', hid, 'payments', `${ym}_${line.id}`));
  if (line.goalId) b.update(doc(db, 'households', hid, 'goals', line.goalId), { saved: increment(-line.amount) });
  await b.commit();
}

/** A goal and its monthly transfer (a fixed item in "Oszczędności") are saved together. */
export async function saveGoal(hid, id, g) {
  const b = writeBatch(db);
  const gref = id ? doc(db, 'households', hid, 'goals', id) : doc(col(hid, 'goals'));
  const fref = doc(db, 'households', hid, 'fixed', 'goal_' + gref.id);
  b.set(gref, g, { merge: true });
  b.set(fref, { name: 'Cel: ' + g.name, category: 'Oszczędności', expected: g.monthly, dueDay: g.dueDay, goalId: gref.id, active: g.monthly > 0 }, { merge: true });
  await b.commit();
}
export async function deleteGoal(hid, id) {
  const b = writeBatch(db);
  b.delete(doc(db, 'households', hid, 'goals', id));
  b.delete(doc(db, 'households', hid, 'fixed', 'goal_' + id));
  await b.commit();
}
