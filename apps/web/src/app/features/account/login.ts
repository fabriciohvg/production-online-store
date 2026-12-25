import { Component, inject, input, signal } from '@angular/core';
import { FormField, FormRoot, form, required } from '@angular/forms/signals';
import { Router, RouterLink } from '@angular/router';
import { Auth } from '../../core/auth';
import { FormFieldRow } from '../../ui/form-field';
import { toFormErrors } from '../../ui/server-errors';

@Component({
  imports: [FormField, FormRoot, FormFieldRow, RouterLink],
  template: `
    <form class="stack narrow card" [formRoot]="form">
      <h1>Sign in</h1>
      <app-form-field label="Email" [field]="form.email">
        <input type="email" autocomplete="email" [formField]="form.email" />
      </app-form-field>
      <app-form-field label="Password" [field]="form.password">
        <input type="password" autocomplete="current-password" [formField]="form.password" />
      </app-form-field>
      @for (error of form().errors(); track $index) {
        <p class="notice error" role="alert">{{ error.message }}</p>
      }
      <button class="primary" [disabled]="form().submitting()">Sign in</button>
      <p class="small">New here? <a routerLink="/register" [queryParams]="{ returnUrl: returnUrl() }">Create an account</a></p>
    </form>
  `,
})
export class Login {
  readonly returnUrl = input<string>();
  private readonly auth = inject(Auth);
  private readonly router = inject(Router);

  protected readonly form = form(
    signal({ email: '', password: '' }),
    (path) => {
      required(path.email, { message: 'Enter your email' });
      required(path.password, { message: 'Enter your password' });
    },
    {
      submission: {
        action: async (field) => {
          const { email, password } = field().value();
          try {
            await this.auth.signIn(email, password);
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
