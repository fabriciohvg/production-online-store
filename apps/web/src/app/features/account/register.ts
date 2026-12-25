import { Component, inject, input, signal } from '@angular/core';
import { email, FormField, FormRoot, form, minLength, required } from '@angular/forms/signals';
import { Router, RouterLink } from '@angular/router';
import { Auth } from '../../core/auth';
import { FormFieldRow } from '../../ui/form-field';
import { toFormErrors } from '../../ui/server-errors';

@Component({
  imports: [FormField, FormRoot, FormFieldRow, RouterLink],
  template: `
    <form class="stack narrow card" [formRoot]="form">
      <h1>Create account</h1>
      <app-form-field label="Name" [field]="form.name">
        <input autocomplete="name" [formField]="form.name" />
      </app-form-field>
      <app-form-field label="Email" [field]="form.email">
        <input type="email" autocomplete="email" [formField]="form.email" />
      </app-form-field>
      <app-form-field label="Password" hint="At least 8 characters" [field]="form.password">
        <input type="password" autocomplete="new-password" [formField]="form.password" />
      </app-form-field>
      @for (error of form().errors(); track $index) {
        <p class="notice error" role="alert">{{ error.message }}</p>
      }
      <button class="primary" [disabled]="form().submitting()">Create account</button>
      <p class="small">Have an account? <a routerLink="/login" [queryParams]="{ returnUrl: returnUrl() }">Sign in</a></p>
    </form>
  `,
})
export class Register {
  readonly returnUrl = input<string>();
  private readonly auth = inject(Auth);
  private readonly router = inject(Router);

  protected readonly form = form(
    signal({ name: '', email: '', password: '' }),
    (path) => {
      required(path.name, { message: 'Enter your name' });
      required(path.email, { message: 'Enter your email' });
      email(path.email, { message: 'Enter a valid email address' });
      minLength(path.password, 8, { message: 'Use at least 8 characters' });
    },
    {
      submission: {
        action: async (field) => {
          const value = field().value();
          try {
            await this.auth.register(value.name, value.email, value.password);
          } catch (error) {
            return toFormErrors(error, field, { email: field.email, password: field.password });
          }
          await this.router.navigateByUrl(this.returnUrl() || '/');
          return undefined;
        },
      },
    },
  );
}
