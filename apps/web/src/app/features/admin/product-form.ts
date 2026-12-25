import { HttpClient, HttpEventType, httpResource } from '@angular/common/http';
import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import {
  FormField,
  FormRoot,
  form,
  required,
  type TreeValidationResult,
} from '@angular/forms/signals';
import { Router, RouterLink } from '@angular/router';
import type { AdminProduct, Category, PresignedUpload } from '@shop/contracts';
import { firstValueFrom, lastValueFrom, tap } from 'rxjs';
import { ApiError, messageOf } from '../../core/problem';
import { FormFieldRow } from '../../ui/form-field';
import { LoadError } from '../../ui/load-error';
import { toFormErrors } from '../../ui/server-errors';

interface Model {
  name: string;
  slug: string;
  description: string;
  price: number | null;
  stock: number | null;
  categoryId: string;
  imageKey: string;
}

const EMPTY: Model = {
  name: '',
  slug: '',
  description: '',
  price: null,
  stock: 0,
  categoryId: '',
  imageKey: '',
};

@Component({
  imports: [FormField, FormRoot, FormFieldRow, RouterLink, LoadError],
  template: `
    <div class="stack medium">
      <a routerLink="/admin/products">All products</a>
      <h1>{{ id() ? 'Edit product' : 'New product' }}</h1>
      @if (existing.error()) {
        <app-load-error [error]="existing.error()" (retry)="existing.reload()" />
      } @else if (existing.isLoading()) {
        <div class="skeleton" aria-label="Loading product"></div>
      } @else {
        <form class="stack card" [formRoot]="form">
          <app-form-field label="Name" [field]="form.name"><input [formField]="form.name" /></app-form-field>
          <app-form-field label="Slug" hint="Used in the address, for example oak-chair" [field]="form.slug">
            <input [formField]="form.slug" />
          </app-form-field>
          <app-form-field label="Description" [field]="form.description"><textarea [formField]="form.description"></textarea></app-form-field>
          <div class="grid" style="--min: 160px">
            <app-form-field label="Price in dollars" [field]="form.price"><input type="number" step="0.01" [formField]="form.price" /></app-form-field>
            <app-form-field label="Stock" [field]="form.stock"><input type="number" step="1" [formField]="form.stock" /></app-form-field>
          </div>
          <app-form-field label="Category" [field]="form.categoryId">
            <select [formField]="form.categoryId">
              <option value="">None</option>
              @for (c of categoryOptions(); track c.id) { <option [value]="c.id">{{ c.label }}</option> }
            </select>
          </app-form-field>
          <app-form-field label="Image" hint="JPEG, PNG or WebP, up to 5 MB" [field]="form.imageKey">
            <input type="file" accept="image/jpeg,image/png,image/webp" [disabled]="uploading()" (change)="upload($any($event.target))" />
          </app-form-field>
          <div aria-live="polite" class="stack">
            @if (uploading()) { <progress [value]="progress()" max="100">{{ progress() }}%</progress> }
            @if (uploadError(); as message) { <p class="error-text">{{ message }}</p> }
          </div>
          @if (preview(); as url) { <img class="picture card" style="padding: 0; max-width: 240px" [src]="url" alt="Current product image" /> }

          @for (error of form().errors(); track $index) {
            <p class="notice error" role="alert">{{ error.message }}</p>
          }
          <div class="row">
            <button class="primary" [disabled]="form().submitting() || uploading()">Save product</button>
          </div>
        </form>
      }
    </div>
  `,
})
export class ProductForm {
  readonly id = input<string>();

  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);

  protected readonly existing = httpResource<AdminProduct>(() => {
    const id = this.id();
    return id ? `/api/admin/products/${id}` : undefined;
  });
  private readonly categories = httpResource<Category[]>(() => '/api/categories');
  protected readonly categoryOptions = computed(() =>
    (this.categories.hasValue() ? this.categories.value() : []).map((c) => ({
      id: c.id,
      label: '\u00a0\u00a0\u00a0'.repeat(c.depth) + c.name,
    })),
  );

  private readonly model = linkedSignal<Model>(() => {
    if (!this.existing.hasValue()) return EMPTY;
    const p = this.existing.value();
    return {
      name: p.name,
      slug: p.slug,
      description: p.description,
      price: p.priceCents / 100,
      stock: p.stock,
      categoryId: p.categoryId ?? '',
      imageKey: p.imageKey ?? '',
    };
  });
  protected readonly preview = linkedSignal(() =>
    this.existing.hasValue() ? this.existing.value().imageUrl : null,
  );

  // Only "required" is checked here. Every other rule lives on the server, which answers per field.
  protected readonly form = form(
    this.model,
    (path) => {
      required(path.name, { message: 'Enter a name' });
      required(path.slug, { message: 'Enter a slug' });
      required(path.price, { message: 'Enter a price' });
      required(path.stock, { message: 'Enter the stock' });
    },
    { submission: { action: (field) => this.save(field().value()) } },
  );

  protected readonly uploading = signal(false);
  protected readonly progress = signal(0);
  protected readonly uploadError = signal('');

  private async save(value: Model): Promise<TreeValidationResult> {
    const body = {
      name: value.name,
      slug: value.slug,
      description: value.description,
      priceCents: Math.round((value.price ?? 0) * 100),
      stock: value.stock,
      categoryId: value.categoryId || null,
      imageKey: value.imageKey || null,
    };
    const id = this.id();
    try {
      await firstValueFrom(
        id
          ? this.http.patch(`/api/admin/products/${id}`, body)
          : this.http.post('/api/admin/products', body),
      );
    } catch (error) {
      const { name, slug, description, price, stock, categoryId, imageKey } = this.form;
      return toFormErrors(error, this.form, {
        name,
        slug,
        description,
        priceCents: price,
        stock,
        categoryId,
        imageKey,
      });
    }
    await this.router.navigate(['/admin/products']);
    return undefined;
  }

  /** The API only signs. The file itself goes from the browser straight to storage. */
  protected async upload(field: HTMLInputElement) {
    const file = field.files?.[0];
    if (!file) return;
    this.uploadError.set('');
    this.progress.set(0);
    this.uploading.set(true);
    try {
      const target = await firstValueFrom(
        this.http.post<PresignedUpload>('/api/admin/uploads/presign', {
          contentType: file.type,
          contentLength: file.size,
        }),
      );
      await lastValueFrom(
        this.http
          .put(target.url, file, {
            headers: { 'Content-Type': file.type },
            observe: 'events',
            reportProgress: true,
            responseType: 'text',
          })
          .pipe(
            tap((event) => {
              if (event.type === HttpEventType.UploadProgress && event.total) {
                this.progress.set(Math.round((event.loaded / event.total) * 100));
              }
            }),
          ),
      );
      this.model.update((m) => ({ ...m, imageKey: target.key }));
      this.preview.set(target.publicUrl);
    } catch (error) {
      const fields = error instanceof ApiError ? error.fieldErrors : [];
      this.uploadError.set(
        fields.some((e) => e.field === 'contentLength')
          ? 'The image must be 5 MB or smaller.'
          : fields.some((e) => e.field === 'contentType')
            ? 'Choose a JPEG, PNG or WebP image.'
            : `The upload failed. ${messageOf(error)}`,
      );
      field.value = '';
    } finally {
      this.uploading.set(false);
    }
  }
}
