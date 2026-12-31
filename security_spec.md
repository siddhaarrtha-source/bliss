# Security Specification — Bliss Storefront

## 1. Data Invariants
1. **Catalog & Taxonomy Integrity**: Only verified store administrators (`isAdmin()`) may create, update, or delete `/products/{productId}` documents or write `/catalogConfig/taxonomy`. Public visitors and customers may only read active products (`resource.data.isActive == true`) and `/catalogConfig/taxonomy`.
2. **PII Isolation**: Customer profiles (`/users/{userId}`) and orders (`/orders/{orderId}`) contain PII (email, phone, shipping address) and are strictly readable only by the owning user (`request.auth.uid == userId`) or an administrator.
3. **Order Ownership & Temporal Integrity**: An order can only be created by an email-verified authenticated user where `incoming().userId == request.auth.uid` (with `deliveryStatus == 'order_placed'`) or by an administrator (`isAdmin()`) syncing local/guest orders, with `incoming().createdAt == request.time` and `incoming().updatedAt == request.time`. `userId`, `orderNumber`, and `createdAt` are immutable after creation; `invoiceNumber` can only be issued or cleared by `isAdmin()` alongside payment verification/refund state.
4. **Payment & Delivery Integrity**: Customers cannot mutate `paymentStatus`, `paymentVerification`, `totalAmount`, `trackingNumber`, or `carrier` after order creation. Customers may only cancel an order while `deliveryStatus == 'order_placed'`; once an order reaches `'delivered'` or `'cancelled'`, non-admin updates are locked. Storefront UPI/QR payment configuration (`/catalogConfig/payment`) and sequence counters (`/appSettings/counters`) are readable publicly without PII and writable only by `isAdmin()`.
5. **No Self-Assigned Privileges**: Users cannot write to `/admins/{userId}` unless they are the bootstrapped verified admin (`pmcblissproduct@gmail.com`).
6. **Immutable Bounded Product Media**: `/productMedia/{mediaId}` assets can only be created or deleted by verified admins (`isAdmin()`), are immutable (`allow update: if false`), cannot be listed (`allow list: if false`), and strictly enforce allowed MIME types and `<= 400,000` char base64 payload bounds.
7. **Login Audit Isolation**: `/loginEvents/{eventId}` entries are strictly readable (`get`/`list`) only by `isAdmin()`, immutable after creation, and creatable only by an authenticated non-anonymous user matching `incoming().uid == request.auth.uid` (or by `isAdmin()`).
8. **Distributor Application & Self-Approval Lock**: `/distributors/{userId}` can only be created by the owning non-anonymous user (`isOwner(userId)`) with `status == 'pending'`, empty `distributorCode`, and `email == request.auth.token.email` (or by `isAdmin()`). Non-admins can NEVER update `/distributors/{userId}` (preventing self-approval or KYC tampering after submission); only `isAdmin()` may transition `status` (`pending` / `approved` / `rejected` / `suspended`), issue `distributorCode`, or record `rejectionReason`. Listing `/distributors` is strictly `isAdmin()` only.
9. **Confidential KYC Document Isolation**: `/distributorKycMedia/{mediaId}` (Aadhaar Front, Aadhaar Back, PAN Card images) cannot be listed (`allow list: if false`) or read publicly; single-document `get` is strictly restricted to `resource.data.ownerUid == request.auth.uid` or `isAdmin()`, with bounded MIME types and payload size.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Identity Spoofing on Order Create**: Customer A (`uid_A`) submits `/orders/ord_1` with `userId: "uid_B"`. -> **DENIED**
2. **Shadow Field Injection on Order Create**: Customer submits `/orders/ord_2` with extra field `discountOverride: 100`. -> **DENIED**
3. **Unverified Email Order Attempt**: Authenticated user with `email_verified: false` tries to create `/orders/ord_3`. -> **DENIED**
4. **Privilege Escalation on Admin Doc**: Normal user tries to create `/admins/uid_A`. -> **DENIED**
5. **Email Spoofing Admin Bypass**: User with `email: "pmcblissproduct@gmail.com"` but `email_verified: false` tries to write `/products/p1`. -> **DENIED**
6. **Cross-User Order Snooping (Get)**: Customer A tries to `get(/orders/ord_of_B)`. -> **DENIED**
7. **Blanket Order List Scraping**: Customer A tries to `list(/orders)` without filtering to `userId == uid_A`. -> **DENIED**
8. **Payment Status Forgery on Update**: Customer A tries to update `/orders/ord_A` setting `paymentStatus: "verified"` or `totalAmount: 0.01`. -> **DENIED**
9. **Terminal State Bypass**: Customer A tries to cancel `/orders/ord_A` after `deliveryStatus` is already `"delivered"`. -> **DENIED**
10. **ID Poisoning**: Attacker targets `/orders/` with a 500-character or special-character document ID `ord$../evil`. -> **DENIED**
11. **Temporal Timestamp Forgery**: Customer submits `/orders/ord_4` with backdated `createdAt` (`!= request.time`). -> **DENIED**
12. **Unbounded Array / Resource Exhaustion**: Attacker submits `/orders/ord_5` with 26 items or `/catalogConfig/taxonomy` with 101 categories as non-admin. -> **DENIED**
13. **Distributor Self-Approval Attack**: Signed-up user creates `/distributors/uid_D` with `status: "approved"` or updates their pending doc to `status: "approved"`. -> **DENIED**
14. **KYC Document Snooping**: Public visitor or another user tries to `get` or `list` `/distributorKycMedia/*` belonging to Distributor D. -> **DENIED**

