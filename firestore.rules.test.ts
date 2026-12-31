/**
 * Security Rules Verification Suite (Dirty Dozen Adversarial Payloads)
 * Maps each of the 12 adversarial payloads from security_spec.md to the
 * deterministic guard expression in DRAFT_firestore.rules / firestore.rules.
 */

export interface DirtyDozenCheck {
  id: number;
  name: string;
  targetPath: string;
  expectedOutcome: 'PERMISSION_DENIED';
  enforcingRule: string;
}

export const dirtyDozenChecks: DirtyDozenCheck[] = [
  {
    id: 1,
    name: 'Identity Spoofing on Order Create',
    targetPath: '/orders/ord_1',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingRule: 'incoming().userId == request.auth.uid',
  },
  {
    id: 2,
    name: 'Shadow Field Injection on Order Create',
    targetPath: '/orders/ord_2',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingRule: 'data.keys().hasOnly([...]) inside isValidOrder()',
  },
  {
    id: 3,
    name: 'Unverified Email Order Attempt',
    targetPath: '/orders/ord_3',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingRule: 'isVerifiedUser() requires request.auth.token.email_verified == true',
  },
  {
    id: 4,
    name: 'Privilege Escalation on Admin Doc',
    targetPath: '/admins/uid_A',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingRule: 'isBootstrappedAdmin() restricts /admins writes',
  },
  {
    id: 5,
    name: 'Email Spoofing Admin Bypass',
    targetPath: '/products/p1',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingRule: 'isBootstrappedAdmin() checks request.auth.token.email_verified == true',
  },
  {
    id: 6,
    name: 'Cross-User Order Snooping (Get)',
    targetPath: '/orders/ord_of_B',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingRule: 'resource.data.userId == request.auth.uid || isAdmin()',
  },
  {
    id: 7,
    name: 'Blanket Order List Scraping',
    targetPath: '/orders',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingRule: 'allow list enforces resource.data.userId == request.auth.uid || isAdmin()',
  },
  {
    id: 8,
    name: 'Payment Status Forgery on Update',
    targetPath: '/orders/ord_A',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingRule: 'Non-admin affectedKeys().hasOnly(["deliveryStatus", "trackingEvents", "updatedAt"])',
  },
  {
    id: 9,
    name: 'Terminal State Bypass',
    targetPath: '/orders/ord_A',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingRule: 'existing().deliveryStatus == "order_placed" blocks updates to delivered/cancelled',
  },
  {
    id: 10,
    name: 'ID Poisoning',
    targetPath: '/orders/ord$..evil',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingRule: "isValidId(orderId) enforces ^[a-zA-Z0-9_\\-]+$ and <= 128 chars",
  },
  {
    id: 11,
    name: 'Temporal Timestamp Forgery',
    targetPath: '/orders/ord_4',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingRule: 'incoming().createdAt == request.time && incoming().updatedAt == request.time',
  },
  {
    id: 12,
    name: 'Unbounded Array / Resource Exhaustion',
    targetPath: '/orders/ord_5',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingRule: 'data.items.size() <= 25 && data.customerName.size() <= 100',
  },
];
