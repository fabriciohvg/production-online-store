import { Component, computed, input, output } from '@angular/core';

@Component({
  selector: 'app-pagination',
  template: `
    <nav class="row spread" [attr.aria-label]="label()">
      <span class="muted small">{{ summary() }}</span>
      <span class="row">
        <button type="button" [disabled]="page() <= 1" (click)="pageChange.emit(page() - 1)">Previous</button>
        <span class="small">Page {{ page() }} of {{ pages() }}</span>
        <button type="button" [disabled]="page() >= pages()" (click)="pageChange.emit(page() + 1)">Next</button>
      </span>
    </nav>
  `,
})
export class Pagination {
  readonly page = input.required<number>();
  readonly pageSize = input.required<number>();
  readonly total = input.required<number>();
  readonly label = input('Pages');
  readonly pageChange = output<number>();

  protected readonly pages = computed(() => Math.max(1, Math.ceil(this.total() / this.pageSize())));
  protected readonly summary = computed(() => {
    const first = (this.page() - 1) * this.pageSize() + 1;
    const last = Math.min(this.total(), this.page() * this.pageSize());
    const number = (n: number) => n.toLocaleString('en-US');
    return this.total() === 0
      ? 'No results'
      : `${number(first)}–${number(last)} of ${number(this.total())}`;
  });
}
