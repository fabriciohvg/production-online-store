import { Pipe, type PipeTransform } from '@angular/core';

const full = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

export const formatMoney = (cents: number) => full.format(cents / 100);

@Pipe({ name: 'money' })
export class MoneyPipe implements PipeTransform {
  transform(cents: number): string {
    return formatMoney(cents);
  }
}
