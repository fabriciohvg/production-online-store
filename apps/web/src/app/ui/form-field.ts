import { Component, computed, input } from '@angular/core';
import type { ReadonlyFieldTree } from '@angular/forms/signals';

/** Label, control and messages. The control inside the label needs no id. */
@Component({
  selector: 'app-form-field',
  template: `
    <label class="field" [class.invalid]="messages().length">
      <span class="label">{{ label() }}</span>
      <ng-content />
      @if (hint()) { <span class="muted small">{{ hint() }}</span> }
      @for (message of messages(); track $index) {
        <span class="error-text" role="alert">{{ message }}</span>
      }
    </label>
  `,
})
export class FormFieldRow {
  readonly label = input.required<string>();
  readonly hint = input('');
  readonly field = input.required<ReadonlyFieldTree<unknown>>();

  protected readonly messages = computed(() => {
    const state = this.field()();
    return state.touched() ? state.errors().map((e) => e.message ?? 'Is not valid') : [];
  });
}
