import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormField, FormRoot, form, required } from '@angular/forms/signals';
import { ApiError } from '../core/problem';
import { FormFieldRow } from './form-field';
import { toFormErrors } from './server-errors';

const problem = {
  type: 'https://shop.local/problems/validation',
  title: 'Validation failed',
  status: 422,
  requestId: 'req-1',
  errors: [
    { field: 'priceCents', code: 'minimum', message: 'must be >= 0' },
    { field: 'mystery', code: 'x', message: 'is odd' },
  ],
};

@Component({
  imports: [FormField, FormRoot, FormFieldRow],
  template: `
    <form [formRoot]="form">
      <app-form-field label="Name" [field]="form.name"><input id="name" [formField]="form.name" /></app-form-field>
      <app-form-field label="Price" [field]="form.price"><input id="price" type="number" [formField]="form.price" /></app-form-field>
      @for (e of form().errors(); track $index) { <p class="form-error">{{ e.message }}</p> }
      <button>Save</button>
    </form>
  `,
})
class Host {
  sent = 0;
  readonly form = form(
    signal<{ name: string; price: number | null }>({ name: 'Chair', price: -1 }),
    (path) => required(path.name, { message: 'Enter a name' }),
    {
      submission: {
        action: async (field) => {
          this.sent++;
          return toFormErrors(new ApiError(problem), field, {
            name: field.name,
            priceCents: field.price,
          });
        },
      },
    },
  );
}

describe('server errors in a form', () => {
  async function render() {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const submit = async () => {
      root.querySelector('button')?.click();
      await fixture.whenStable();
    };
    const type = async (selector: string, value: string) => {
      const field = root.querySelector<HTMLInputElement>(selector);
      if (!field) throw new Error(`${selector} not found`);
      field.value = value;
      field.dispatchEvent(new Event('input'));
      await fixture.whenStable();
    };
    const rowErrors = () =>
      [...root.querySelectorAll('app-form-field')].map(
        (row) => row.querySelector('.error-text')?.textContent ?? '',
      );
    return { fixture, root, submit, type, rowErrors };
  }

  it('shows each message at its own field, and the unmatched one on the form', async () => {
    const { root, submit, rowErrors } = await render();
    expect(rowErrors()).toEqual(['', '']);
    await submit();
    expect(rowErrors()).toEqual(['', 'Must be >= 0']);
    expect(root.querySelector('.form-error')?.textContent).toBe('mystery: is odd');
  });

  it('clears a server message when its field changes', async () => {
    const { submit, type, rowErrors } = await render();
    await submit();
    await type('#price', '10');
    expect(rowErrors()).toEqual(['', '']);
  });

  it('does not call the server while a client rule fails', async () => {
    const { fixture, submit, type, rowErrors } = await render();
    await type('#name', '');
    await submit();
    expect(fixture.componentInstance.sent).toBe(0);
    expect(rowErrors()[0]).toBe('Enter a name');
  });
});
