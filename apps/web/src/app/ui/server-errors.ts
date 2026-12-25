import type { ReadonlyFieldTree, TreeValidationResult } from '@angular/forms/signals';
import { ApiError, messageOf } from '../core/problem';

/**
 * Turns a failed request into Signal Forms errors. `fields` maps the server's field names to
 * form fields; everything without a match lands on the form itself.
 */
export function toFormErrors(
  error: unknown,
  form: ReadonlyFieldTree<unknown>,
  fields: Record<string, ReadonlyFieldTree<unknown>>,
): TreeValidationResult {
  if (!(error instanceof ApiError) || error.fieldErrors.length === 0) {
    return [{ kind: 'server', message: messageOf(error), fieldTree: form }];
  }
  return error.fieldErrors.map(({ field, message }) => {
    const target = fields[field];
    const text = message.charAt(0).toUpperCase() + message.slice(1);
    return target
      ? { kind: 'server', message: text, fieldTree: target }
      : { kind: 'server', message: `${field}: ${message}`, fieldTree: form };
  });
}
