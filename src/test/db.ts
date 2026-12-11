import { StatemintDB } from '../db/database';
import { newId } from '../db/ids';

/** A fresh, empty database for one test. */
export function testDb(): StatemintDB {
  return new StatemintDB(`test-${newId()}`);
}
