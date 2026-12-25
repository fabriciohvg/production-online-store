import type { ProductSort } from '@shop/contracts';
import { ValidationError } from './errors.ts';

export interface Cursor {
  value: string;
  id: string;
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** Opaque to clients. The sort is inside, so a cursor cannot be reused with another order. */
export function encodeCursor(sort: ProductSort, cursor: Cursor): string {
  return Buffer.from(JSON.stringify([sort, cursor.value, cursor.id])).toString('base64url');
}

export function decodeCursor(sort: ProductSort, valuePattern: RegExp, text: string): Cursor {
  try {
    const parsed: unknown = JSON.parse(Buffer.from(text, 'base64url').toString());
    if (Array.isArray(parsed) && parsed.length === 3) {
      const [cursorSort, value, id] = parsed;
      if (
        cursorSort === sort &&
        typeof value === 'string' &&
        valuePattern.test(value) &&
        typeof id === 'string' &&
        UUID.test(id)
      ) {
        return { value, id };
      }
    }
  } catch {
    // Not JSON: same answer as any other bad cursor.
  }
  throw new ValidationError([
    { field: 'cursor', code: 'cursor', message: 'is not valid for this sort order' },
  ]);
}
