import { getDatabase, get, onValue, ref, query, orderByChild, equalTo, limitToFirst, runTransaction, update } from 'firebase/database';
import { firebaseApp } from './firebaseApp';

export const database = getDatabase(firebaseApp);
export { get, onValue, ref, query, orderByChild, equalTo, limitToFirst, runTransaction, update };
