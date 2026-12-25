import type { Routes } from '@angular/router';
import { adminOnly, signedIn } from './core/guards';
import { Catalog } from './features/catalog/catalog';

const title = (text: string) => `${text} · Fieldstock`;

export const routes: Routes = [
  { path: '', component: Catalog, title: 'Fieldstock' },
  {
    path: 'products/:slug',
    loadComponent: () => import('./features/product/product').then((m) => m.ProductPage),
  },
  {
    path: 'login',
    title: title('Sign in'),
    loadComponent: () => import('./features/account/login').then((m) => m.Login),
  },
  {
    path: 'register',
    title: title('Create account'),
    loadComponent: () => import('./features/account/register').then((m) => m.Register),
  },
  {
    path: 'cart',
    title: title('Cart'),
    canMatch: [signedIn],
    loadComponent: () => import('./features/cart/cart').then((m) => m.CartPage),
  },
  {
    path: 'checkout',
    title: title('Checkout'),
    canMatch: [signedIn],
    loadComponent: () => import('./features/checkout/checkout').then((m) => m.Checkout),
  },
  {
    path: 'orders',
    title: title('Orders'),
    canMatch: [signedIn],
    loadComponent: () => import('./features/orders/order-list').then((m) => m.OrderList),
  },
  {
    path: 'orders/:id',
    title: title('Order'),
    canMatch: [signedIn],
    loadComponent: () => import('./features/orders/order-detail').then((m) => m.OrderDetail),
  },
  {
    path: 'admin',
    canMatch: [adminOnly],
    loadChildren: () => import('./features/admin/admin.routes').then((m) => m.adminRoutes),
  },
  {
    path: 'forbidden',
    title: title('No access'),
    data: { heading: 'No access', text: 'Your account cannot open this page.' },
    loadComponent: () => import('./features/account/message').then((m) => m.Message),
  },
  {
    path: '**',
    title: title('Not found'),
    data: { heading: 'Page not found', text: 'Check the address, or go back to the catalog.' },
    loadComponent: () => import('./features/account/message').then((m) => m.Message),
  },
];
