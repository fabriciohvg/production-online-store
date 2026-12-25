import { Service, signal } from '@angular/core';

/** Development only: asks the API's chaos plugin to slow down or fail each request. */
@Service()
export class Debug {
  readonly delayMs = signal(0);
  readonly failWith = signal(0);

  headers(): Record<string, string> {
    return {
      ...(this.delayMs() && { 'X-Debug-Delay': String(this.delayMs()) }),
      ...(this.failWith() && { 'X-Debug-Fail': String(this.failWith()) }),
    };
  }
}
