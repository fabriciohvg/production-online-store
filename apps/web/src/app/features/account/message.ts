import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  imports: [RouterLink],
  template: `
    <div class="stack narrow">
      <h1>{{ heading() }}</h1>
      <p>{{ text() }}</p>
      <a routerLink="/">Back to the catalog</a>
    </div>
  `,
})
export class Message {
  readonly heading = input('');
  readonly text = input('');
}
