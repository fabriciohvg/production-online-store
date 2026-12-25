import { DatePipe } from '@angular/common';
import { HttpClient, httpResource } from '@angular/common/http';
import { Component, inject, input, linkedSignal, output, signal } from '@angular/core';
import { FormField, FormRoot, form } from '@angular/forms/signals';
import { RouterLink } from '@angular/router';
import type { Page, Review } from '@shop/contracts';
import { firstValueFrom } from 'rxjs';
import { Session } from '../../core/session';
import { FormFieldRow } from '../../ui/form-field';
import { LoadError } from '../../ui/load-error';
import { Pagination } from '../../ui/pagination';
import { toFormErrors } from '../../ui/server-errors';
import { Stars } from '../../ui/stars';

const PAGE_SIZE = 5;

@Component({
  selector: 'app-reviews',
  imports: [DatePipe, FormField, FormRoot, FormFieldRow, RouterLink, Pagination, Stars, LoadError],
  template: `
    <section class="stack medium" aria-labelledby="reviews-title">
      <h2 id="reviews-title">Reviews</h2>
      @if (reviews.hasValue()) {
        @let result = reviews.value();
        <ul class="lines">
          @for (r of result.items; track r.id) {
            <li>
              <div class="stack tight grow">
                <span class="row spread small">
                  <span class="row"><app-stars [rating]="r.rating" /><strong>{{ r.authorName }}</strong></span>
                  <span class="muted">{{ r.createdAt | date: 'mediumDate' }}</span>
                </span>
                <p>{{ r.body }}</p>
              </div>
            </li>
          } @empty { <li class="muted">Be the first to review this product.</li> }
        </ul>
        @if (result.total > pageSize) {
          <app-pagination label="Review pages" [page]="result.page" [pageSize]="pageSize" [total]="result.total" (pageChange)="page.set($event)" />
        }
      } @else if (reviews.error()) {
        <app-load-error [error]="reviews.error()" (retry)="reviews.reload()" />
      } @else {
        <p class="muted">Loading reviews</p>
      }

      @if (sent()) {
        <p class="notice" role="status">Thank you. Your review is published.</p>
      } @else if (session.user()) {
        <form class="stack card" [formRoot]="form">
          <h3>Write a review</h3>
          <app-form-field label="Rating" [field]="form.rating">
            <select [formField]="form.rating">
              @for (n of ['5', '4', '3', '2', '1']; track n) { <option [value]="n">{{ n }} of 5</option> }
            </select>
          </app-form-field>
          <app-form-field label="Your review" [field]="form.body">
            <textarea [formField]="form.body"></textarea>
          </app-form-field>
          @for (error of form().errors(); track $index) {
            <p class="notice error" role="alert">{{ error.message }}</p>
          }
          <div><button class="primary" [disabled]="form().submitting()">Publish review</button></div>
        </form>
      } @else {
        <p><a routerLink="/login">Sign in</a> to write a review.</p>
      }
    </section>
  `,
})
export class Reviews {
  readonly productId = input.required<string>();
  readonly reviewed = output();

  protected readonly session = inject(Session);
  private readonly http = inject(HttpClient);
  protected readonly pageSize = PAGE_SIZE;
  protected readonly page = linkedSignal({ source: this.productId, computation: () => 1 });
  protected readonly sent = linkedSignal({ source: this.productId, computation: () => false });

  protected readonly reviews = httpResource<Page<Review>>(() => ({
    url: `/api/products/${this.productId()}/reviews`,
    params: { page: this.page(), pageSize: PAGE_SIZE },
  }));

  // No client rules here on purpose: the messages come from the server.
  protected readonly form = form(signal({ rating: '5', body: '' }), {
    submission: {
      action: async (field) => {
        const { rating, body } = field().value();
        try {
          await firstValueFrom(
            this.http.post(`/api/products/${this.productId()}/reviews`, {
              rating: Number(rating),
              body,
            }),
          );
        } catch (error) {
          return toFormErrors(error, field, { rating: field.rating, body: field.body });
        }
        this.sent.set(true);
        this.page.set(1);
        this.reviews.reload();
        this.reviewed.emit();
        return undefined;
      },
    },
  });
}
