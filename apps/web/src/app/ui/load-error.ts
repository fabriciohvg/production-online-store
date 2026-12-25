import { Component, computed, input, output } from '@angular/core';
import { ApiError, messageOf } from '../core/problem';

@Component({
  selector: 'app-load-error',
  template: `
    <div class="notice error row spread" role="alert">
      <span>
        {{ message() }}
        @if (requestId(); as id) { <span class="small">(reference {{ id }})</span> }
      </span>
      <button type="button" (click)="retry.emit()">Try again</button>
    </div>
  `,
})
export class LoadError {
  readonly error = input.required<unknown>();
  readonly retry = output();
  protected readonly message = computed(() => messageOf(this.error()));
  protected readonly requestId = computed(() => {
    const error = this.error();
    return error instanceof ApiError && error.status >= 500 ? error.problem.requestId : '';
  });
}
