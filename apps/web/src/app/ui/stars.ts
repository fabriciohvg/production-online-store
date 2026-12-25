import { Component, computed, input } from '@angular/core';

@Component({
  selector: 'app-stars',
  template: `
    <span class="stars" aria-hidden="true">{{ text() }}</span>
    <span class="visually-hidden">Rated {{ rating() }} out of 5</span>
  `,
})
export class Stars {
  readonly rating = input.required<number>();
  protected readonly text = computed(() => {
    const filled = Math.round(this.rating());
    return '★'.repeat(filled) + '☆'.repeat(5 - filled);
  });
}
