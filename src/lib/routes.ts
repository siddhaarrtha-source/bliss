import type React from 'react';
import type { Product } from '../shared/catalog';

export type ActiveView =
  | 'home'
  | 'shop'
  | 'product'
  | 'about'
  | 'contact'
  | 'account'
  | 'privacy'
  | 'return-policy'
  | 'terms'
  | 'orders'
  | 'tracking'
  | 'admin'
  | 'distributor'
  | 'offline-pos';

export interface ParsedRoute {
  view: ActiveView;
  category?: string;
  subcategory?: string;
  productSlugOrId?: string;
  trackingOrder?: string;
  accountTab?: 'login' | 'signup';
  distributorTab?: 'login' | 'signup';
  authAction?: {
    mode: 'resetPassword' | 'verifyEmail';
    oobCode: string;
  } | null;
}

export function slugifyProductName(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function getProductPath(product: Pick<Product, 'id' | 'name'>, allProducts?: Product[]): string {
  const baseSlug = slugifyProductName(product.name);
  if (!baseSlug) {
    return `/product/${encodeURIComponent(product.id)}`;
  }

  if (allProducts && allProducts.length > 0) {
    const duplicateCount = allProducts.filter(
      (p) => slugifyProductName(p.name) === baseSlug
    ).length;
    if (duplicateCount > 1) {
      return `/product/${encodeURIComponent(`${baseSlug}--${product.id}`)}`;
    }
  }

  return `/product/${encodeURIComponent(baseSlug)}`;
}

export function findProductBySlugOrId(
  slugOrId: string,
  products: Product[],
  includeInactive = false
): Product | null {
  const raw = decodeURIComponent(slugOrId).trim();
  if (!raw) return null;

  const pool = includeInactive ? products : products.filter((p) => p.isActive);

  // 1. Exact ID match
  const byId = pool.find((p) => p.id === raw);
  if (byId) return byId;

  // 2. Disambiguated `<slug>--<id>` match
  const separatorIdx = raw.lastIndexOf('--');
  if (separatorIdx !== -1) {
    const embeddedId = raw.slice(separatorIdx + 2);
    const byEmbeddedId = pool.find((p) => p.id === embeddedId);
    if (byEmbeddedId) return byEmbeddedId;
  }

  // 3. Exact slug match
  const normalized = slugifyProductName(raw);
  const bySlug = pool.find((p) => slugifyProductName(p.name) === normalized);
  if (bySlug) return bySlug;

  return null;
}

export function getViewPath(
  view: ActiveView,
  options?: {
    category?: string;
    subcategory?: string;
    product?: Pick<Product, 'id' | 'name'>;
    allProducts?: Product[];
    trackingOrder?: string;
    accountTab?: 'login' | 'signup';
    distributorTab?: 'login' | 'signup';
  }
): string {
  switch (view) {
    case 'home':
      return '/';
    case 'shop': {
      const cat = options?.category?.trim();
      const sub = options?.subcategory?.trim();
      const params = new URLSearchParams();
      if (cat && cat !== 'All') {
        params.set('category', cat);
      }
      if (sub && sub !== 'All' && cat && cat !== 'All') {
        params.set('subcategory', sub);
      }
      const query = params.toString();
      return query ? `/shop?${query}` : '/shop';
    }
    case 'product':
      if (options?.product) {
        return getProductPath(options.product, options.allProducts);
      }
      return '/shop';
    case 'about':
      return '/about-us';
    case 'contact':
      return '/contact';
    case 'account':
      return options?.accountTab === 'signup' ? '/account?tab=signup' : '/account';
    case 'orders':
      return '/orders';
    case 'tracking': {
      const orderNum = options?.trackingOrder?.trim();
      if (orderNum) {
        return `/track?order=${encodeURIComponent(orderNum)}`;
      }
      return '/track';
    }
    case 'privacy':
      return '/privacy-policy';
    case 'return-policy':
      return '/return-refund-policy';
    case 'terms':
      return '/terms-and-conditions';
    case 'admin':
      return '/admin';
    case 'distributor':
      return options?.distributorTab === 'signup' ? '/distributor-signup' : '/distributor';
    case 'offline-pos':
      return '/offline-pos';
  }
}

export function parseLocationToRoute(pathname: string, search: string): ParsedRoute {
  const params = new URLSearchParams(search);
  const mode = params.get('mode');
  const oobCode = params.get('oobCode');
  const authAction =
    (mode === 'resetPassword' || mode === 'verifyEmail') && oobCode
      ? ({ mode, oobCode } as const)
      : null;

  const trimmedPath = pathname.replace(/\/+$/, '') || '/';
  const lowerPath = trimmedPath.toLowerCase();

  if (authAction) {
    return { view: 'account', authAction };
  }

  if (lowerPath === '/' || lowerPath === '/home') {
    return { view: 'home' };
  }
  if (lowerPath === '/shop' || lowerPath === '/products') {
    const category = params.get('category') || 'All';
    return {
      view: 'shop',
      category,
      subcategory: category !== 'All' ? params.get('subcategory') || '' : '',
    };
  }
  if (lowerPath.startsWith('/product/')) {
    const slugOrId = trimmedPath.slice('/product/'.length).split('/')[0] || '';
    if (slugOrId) {
      return { view: 'product', productSlugOrId: decodeURIComponent(slugOrId) };
    }
    return { view: 'shop', category: 'All' };
  }
  if (lowerPath === '/about' || lowerPath === '/about-us') {
    return { view: 'about' };
  }
  if (lowerPath === '/contact' || lowerPath === '/contact-us') {
    return { view: 'contact' };
  }
  if (lowerPath === '/account' || lowerPath === '/my-account' || lowerPath === '/customer-login') {
    return {
      view: 'account',
      accountTab: params.get('tab') === 'signup' ? 'signup' : 'login',
    };
  }
  if (lowerPath === '/customer-signup' || lowerPath === '/customer-signin') {
    return { view: 'account', accountTab: 'signup' };
  }
  if (lowerPath === '/orders' || lowerPath === '/my-orders') {
    return { view: 'orders' };
  }
  if (lowerPath === '/track' || lowerPath === '/tracking' || lowerPath === '/track-order') {
    return {
      view: 'tracking',
      trackingOrder: params.get('order') || '',
    };
  }
  if (lowerPath === '/privacy' || lowerPath === '/privacy-policy') {
    return { view: 'privacy' };
  }
  if (
    lowerPath === '/return-refund-policy' ||
    lowerPath === '/return-policy' ||
    lowerPath === '/refund-policy' ||
    lowerPath === '/returns'
  ) {
    return { view: 'return-policy' };
  }
  if (
    lowerPath === '/terms-and-conditions' ||
    lowerPath === '/terms-conditions' ||
    lowerPath === '/terms-of-service' ||
    lowerPath === '/terms'
  ) {
    return { view: 'terms' };
  }
  if (lowerPath === '/admin') {
    return { view: 'admin' };
  }
  if (lowerPath === '/distributor' || lowerPath === '/distributor-login') {
    return { view: 'distributor', distributorTab: 'login' };
  }
  if (lowerPath === '/distributor-signup' || lowerPath === '/distributor-register') {
    return { view: 'distributor', distributorTab: 'signup' };
  }
  if (
    lowerPath === '/offline-pos' ||
    lowerPath === '/pos' ||
    lowerPath === '/offline-billing' ||
    lowerPath === '/offline-store'
  ) {
    return { view: 'offline-pos' };
  }

  return { view: 'home' };
}

export function isModifiedLinkClick(e: React.MouseEvent<HTMLElement>): boolean {
  return e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0;
}
