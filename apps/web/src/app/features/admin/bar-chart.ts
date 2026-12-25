import { Component, computed, input, signal } from '@angular/core';

export interface Bar {
  label: string;
  value: number;
  /** Extra line in the tooltip. */
  note: string;
}

const WIDTH = 800;
const LEFT = 56;
const compact = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  notation: 'compact',
  maximumFractionDigits: 1,
});
const money = (cents: number) => compact.format(cents / 100);

/** A round step (1, 2 or 5 times a power of ten) that needs about four gridlines. */
export function niceStep(max: number): number {
  const raw = max / 4 || 1;
  const power = 10 ** Math.floor(Math.log10(raw));
  return ([1, 2, 5, 10].find((n) => n * power >= raw) ?? 10) * power;
}

/** Rounded at the data end, square on the baseline. */
function columnPath(x: number, y: number, width: number, height: number): string {
  const r = Math.min(4, width / 2, height);
  return `M${x},${y + height}V${y + r}q0,${-r} ${r},${-r}h${width - 2 * r}q${r},0 ${r},${r}V${y + height}Z`;
}

@Component({
  selector: 'app-column-chart',
  template: `
    <figure class="chart">
      <svg [attr.viewBox]="'0 0 ' + width + ' 260'" role="img" [attr.aria-label]="label()"
        (pointermove)="point($event)" (pointerleave)="active.set(-1)">
        @for (t of ticks(); track t.value) {
          <line class="grid-line" [attr.x1]="left" [attr.x2]="width" [attr.y1]="t.y" [attr.y2]="t.y" />
          <text [attr.x]="left - 8" [attr.y]="t.y + 4" text-anchor="end">{{ t.text }}</text>
        }
        @for (c of columns(); track $index) {
          <path class="bar" [class.dim]="active() >= 0 && active() !== $index" [attr.d]="c.path" />
        }
        @for (l of labels(); track l.x) {
          <text [attr.x]="l.x" y="252" text-anchor="middle">{{ l.text }}</text>
        }
      </svg>
      @if (tooltip(); as t) {
        <div class="tooltip" [style.left.%]="t.left"><strong>{{ t.value }}</strong><br />{{ t.label }}<br />{{ t.note }}</div>
      }
    </figure>
  `,
})
export class ColumnChart {
  readonly bars = input.required<Bar[]>();
  readonly label = input.required<string>();
  protected readonly width = WIDTH;
  protected readonly left = LEFT;
  protected readonly active = signal(-1);

  private readonly top = 16;
  private readonly bottom = 230;
  private readonly slot = computed(() => (WIDTH - LEFT) / Math.max(1, this.bars().length));
  private readonly step = computed(() => niceStep(Math.max(0, ...this.bars().map((b) => b.value))));
  private readonly ceiling = computed(() => {
    const max = Math.max(0, ...this.bars().map((b) => b.value));
    return Math.max(1, Math.ceil(max / this.step())) * this.step();
  });
  private readonly y = (value: number) =>
    this.bottom - (value / this.ceiling()) * (this.bottom - this.top);

  protected readonly ticks = computed(() => {
    const count = Math.round(this.ceiling() / this.step());
    return Array.from({ length: count + 1 }, (_, i) => {
      const value = i * this.step();
      return { value, y: this.y(value), text: money(value) };
    });
  });
  protected readonly columns = computed(() => {
    const slot = this.slot();
    const width = Math.max(1, Math.min(24, slot - 2));
    return this.bars().map((bar, i) => {
      const x = LEFT + i * slot + (slot - width) / 2;
      const y = this.y(bar.value);
      return { path: bar.value > 0 ? columnPath(x, y, width, this.bottom - y) : '' };
    });
  });
  protected readonly labels = computed(() => {
    const bars = this.bars();
    const every = Math.max(1, Math.ceil(bars.length / 7));
    return bars.flatMap((bar, i) =>
      i % every === Math.floor(every / 2)
        ? [{ x: Math.min(WIDTH - 20, LEFT + (i + 0.5) * this.slot()), text: bar.label }]
        : [],
    );
  });
  protected readonly tooltip = computed(() => {
    const bar = this.bars()[this.active()];
    if (!bar) return null;
    const x = ((LEFT + (this.active() + 0.5) * this.slot()) / WIDTH) * 100;
    // Stay inside the card at both ends.
    return {
      left: Math.min(90, Math.max(10, x)),
      value: money(bar.value),
      label: bar.label,
      note: bar.note,
    };
  });

  /** The whole slot reacts, because the bars themselves can be very thin. */
  protected point(event: PointerEvent) {
    const box = (event.currentTarget as SVGElement).getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * WIDTH - LEFT;
    const index = Math.floor(x / this.slot());
    this.active.set(index >= 0 && index < this.bars().length ? index : -1);
  }
}

@Component({
  selector: 'app-row-chart',
  template: `
    <figure class="chart">
      <svg [attr.viewBox]="'0 0 ' + width + ' ' + rows().length * 34" role="img" [attr.aria-label]="label()">
        @for (r of rows(); track r.label) {
          <g>
            <title>{{ r.label }}: {{ r.text }}, {{ r.note }}</title>
            <text class="value" x="120" [attr.y]="r.y + 14" text-anchor="end">{{ r.label }}</text>
            <path class="bar" [attr.d]="r.path" />
            <text class="value" [attr.x]="r.end + 8" [attr.y]="r.y + 14">{{ r.text }}</text>
          </g>
        }
      </svg>
    </figure>
  `,
})
export class RowChart {
  readonly bars = input.required<Bar[]>();
  readonly label = input.required<string>();
  protected readonly width = WIDTH;
  protected readonly rows = computed(() => {
    const max = Math.max(1, ...this.bars().map((b) => b.value));
    return this.bars().map((bar, i) => {
      const start = 132;
      const length = Math.max(4, (bar.value / max) * (WIDTH - start - 80));
      const y = i * 34 + 7;
      return {
        label: bar.label,
        note: bar.note,
        text: money(bar.value),
        y,
        end: start + length,
        path: `M${start},${y}h${length - 4}q4,0 4,4v12q0,4 -4,4H${start}Z`,
      };
    });
  });
}
