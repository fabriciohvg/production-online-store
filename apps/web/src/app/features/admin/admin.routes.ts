import type { Routes } from '@angular/router';
import { Dashboard } from './dashboard';
import { ProductForm } from './product-form';
import { ProductTable } from './product-table';

export const adminRoutes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'products' },
  { path: 'products', component: ProductTable, title: 'Products · Fieldstock' },
  { path: 'products/new', component: ProductForm, title: 'New product · Fieldstock' },
  { path: 'products/:id', component: ProductForm, title: 'Edit product · Fieldstock' },
  { path: 'dashboard', component: Dashboard, title: 'Sales · Fieldstock' },
];
