import { createCourier } from '../data/worker.js';
import { db } from '../state.js';
export const courier = createCourier(db);
