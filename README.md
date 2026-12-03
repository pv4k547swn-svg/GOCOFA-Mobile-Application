# GOCOFA Mobile Application

GOCOFA is a mobile-first application for farmer and agricultural operations in Sierra Leone.

## Platform overview

- **Mobile and web client:** Expo SDK 58, React Native 0.88, TypeScript, and Expo Router. The shared client targets iOS and Android, with a web build configured through React Native Web.
- **API:** A Node.js and Express 5 REST API lives in `server/`.
- **Data and access control:** PostgreSQL stores application data. The API uses JWT authentication and role/module permissions.
- **Image and document storage:** Farmer photos use Cloudinary; private loan IDs and signatures are stored in PostgreSQL and served only through permission-checked API routes.

The client and API are separate applications with separate dependency lockfiles. The API is not bundled into the mobile app.

## Get started

1. Install dependencies

   ```bash
   npm install
   ```

2. Start the app

   ```bash
   npx expo start
   ```

## Authentication API

The login and signup screens use the Express API in `server/`, backed by PostgreSQL.

1. Copy the example environment files and set a private JWT secret:

   ```bash
   cp -n .env.example .env
   cp -n server/.env.example server/.env
   ```

2. In `server/.env`, replace `JWT_SECRET` with a random value of at least 32 characters. The example database password is for local development only.
3. Set `DATABASE_URL` in `server/.env` to the PostgreSQL database. For the local PostgreSQL role and database used in development, use host `127.0.0.1`, port `5432`, database `gocofa_dev`, and user `gocofa_app`.

4. Install dependencies and apply migrations:

   ```bash
   cd server
   npm install
   npm run migrate
   ```

5. Start Redis for local API development:

   ```bash
   docker compose up -d redis
   ```

   `REDIS_URL` defaults to `redis://127.0.0.1:6379`; set it in `server/.env` when using a different Redis instance.

6. Run the API locally:

   ```bash
   npm run dev
   ```

To run the Node API and Redis in Docker while keeping PostgreSQL on your Mac:

```bash
cd server
docker compose up --build -d
docker compose ps
```

Compose sets `DATABASE_HOST_OVERRIDE=host.docker.internal` and `REDIS_URL=redis://redis:6379` for the API container, while local development uses the `DATABASE_URL` host and default Redis URL. Your PostgreSQL server must accept TCP connections from Docker Desktop and its `pg_hba.conf` must allow the Docker connection with password authentication. Do not add a `trust` rule for Docker connections.

7. In a separate terminal, start Expo from the project root:

   ```bash
   npx expo start
   ```

`EXPO_PUBLIC_API_URL` defaults to `http://localhost:3001` for the iOS simulator. For Android Expo Go or another physical device, set it in the project-root `.env` to `http://<computer-LAN-IP>:3001`; the device and computer must be on the same Wi-Fi network. The Docker API publishes port 3001 on host interfaces for this development setup. Restart Expo after changing `.env` so the URL is included in the JavaScript bundle. The client accepts either the API origin or the same URL with a trailing `/api`. `app.json` allows local networking for the simulator's HTTP API connection; rebuild the iOS development app after changing this native setting. The API accepts Sierra Leone phone numbers in `+232` format.

### Render free service (temporary staging/demo only)

The root [`render.yaml`](./render.yaml) Blueprint creates the API and PostgreSQL database in Frankfurt. Render's free web service spins down after 15 minutes without traffic and can take about a minute to start again. Free Postgres is limited to 1 GB, expires 30 days after creation, has a 14-day upgrade grace period before deletion, and does not include managed backups. These free instances are not suitable for production or long-lived records. Use synthetic data only; never upload real farmer identity documents or signatures. See [Render free-instance limits](https://render.com/docs/free) and [Render Blueprints](https://render.com/docs/blueprint-spec).

1. Push the repository, including `render.yaml`, to the Git branch you want to deploy.
2. In Render, choose **New → Blueprint**, connect the GitHub repository, and select that branch. Review the proposed `gocofa-staging-api` and `gocofa-staging-db` resources before applying the Blueprint.
3. During setup, enter staging Cloudinary values when Render prompts for `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET`. The Blueprint generates `JWT_SECRET` and links the database's internal connection string as `DATABASE_URL`.
4. Wait for the database and service to become available. The service uses Render's port `10000`, runs migrations before startup, and checks `GET /api/health`. Keep the API and database in the same region; the Blueprint configures both in Frankfurt and disables optional Redis.
5. Copy the service's HTTPS `onrender.com` URL and set `EXPO_PUBLIC_API_URL` to that origin in the Expo/EAS environment used for your staging build. Build a new mobile app because the URL is included at build time.
6. Open `<service-URL>/api/health` to verify the API, then test sign-in and uploads with synthetic records. If using the web client, add its HTTPS origin as `CLIENT_ORIGIN` in the Render service environment. Configure `RESEND_API_KEY` and `RESEND_FROM` there only if staging needs password-reset email.

The free PostgreSQL database is temporary and cannot be backed up on Render's free plan. Upgrade it before the 30-day expiry if you need to preserve staging data; use a paid production setup with backups for real user data. Do not use the database's external URL for the API—the Blueprint uses the private internal connection.

### Offline operation

On mobile, most module-data GET requests use a per-account on-device cache when the API cannot be reached. New farmer, farm, cocoa-purchase, and product records can be saved to a local queue; selected photos are copied to persistent app storage and uploaded during sync. Queued records sync in order so locally created farmer references can be resolved. The root offline panel shows queued records and failures. Records with an uncertain or rejected sync outcome require explicit staff review; check the server before retrying because the request may already have succeeded. Edits, reviews, deletes, profile changes, Marketplace cart checkout, and sign-in still require a connection. Cached records may be stale, remote images not already cached may be unavailable, offline login requires a previously saved mobile session, and clearing app data removes the local cache and queue.

### Password reset

The login screen offers Remember me (which stores only the email or phone number, never the password) and Forgot password. Reset links are emailed with `POST /api/auth/password/forgot` and consumed by `POST /api/auth/password/reset`; tokens are hashed, single-use, and expire after 30 minutes. Emails are delivered through Resend from the verified `connectsierraleone.com` domain using `RESEND_API_KEY` and `RESEND_FROM`, plus `PASSWORD_RESET_URL` in `server/.env`. `PASSWORD_RESET_URL` defaults to `gocofa://reset-password`, which opens the app's reset screen; use an `https://` URL when the web build serves that route. Without a Resend key the API prints the reset link to its console during local development. Accounts registered with a phone number need an email address before they can receive reset links.

New clients use `/api/analytics/modules/:moduleId`; the API temporarily accepts the legacy misspelling `/api/analytics/mopdules/:moduleId` for already-running app bundles. Both routes enforce the same permissions.

The Marketplace catalogue is public to browse. Registered `user` accounts get a buyer experience with Home, Favourites, Cart, Notifications, and Settings, including search and date/location filters, saved favourites and cart, profile settings, and a per-account dark/light theme. The brand/account header is shown only on Home. Notifications combine in-app alerts with the signed-in customer’s private order history and status updates; a red badge shows unread alerts and order decisions. Settings use a circular profile-photo editor for choosing or taking a photo, inline name/contact editing, a dedicated password-change screen, and sign-out within Settings. Guests can browse but must register and sign in to use these features. Adding a product to the cart does not reserve stock; checkout creates pending order requests for staff review without collecting payment.

Run API validation tests with `cd server && npm test`.

The API uses Redis to cache permission-checked farm, farmer, province, chiefdom, product, module analytics, and admin GET responses for up to 30 seconds. Cache keys are isolated by user; successful writes invalidate cached responses. Redis stores only disposable cache entries, not application records.

## Continuous integration

GitHub Actions (`.github/workflows/ci.yml`) and Jenkins (`Jenkinsfile`) run the same checks on Node.js 22: install dependencies from each lockfile, type-check the client, and run the API test suite. These CI jobs do not build or sign iOS/Android binaries, deploy the API, or require database or Cloudinary credentials.

For Jenkins, configure a Linux agent with Node.js 22 and npm available on `PATH`, then create a Pipeline job that loads this repository's `Jenkinsfile`. GitHub Actions runs on pushes and pull requests targeting `main`.

### Role permissions

Migration `004_create_permissions` seeds CRUD permissions for `users`, `agents`, and `field_officers`. The `admin` role receives the full seeded permission set; other roles start with no permissions.

To promote an existing account automatically during Render deploys, set `ADMIN_BOOTSTRAP_EMAIL` to that account's email in the Render service environment before deployment. The Docker startup command applies database migrations first, then promotes the matching account. The deployment fails with an explicit error if no account matches. Remove the variable from Render after a successful promotion.

Admin-only endpoints accept a bearer token:

- `GET /api/admin/analytics` returns account totals by role and monthly registrations for the last six months. The admin dashboard visualizes these live metrics.
- `GET /api/admin/users` lists user, agent, and field officer accounts; `?role=user|agent|field_officer` filters by role.
- `POST /api/admin/users` creates an account with a full name, exactly one email or phone number, password, and user/agent/field-officer role. Admin accounts cannot be created through this form.
- `PUT /api/admin/users/:userId/role` assigns a user, agent, or field officer role. Administrator accounts cannot be reassigned.
- Migration `005_add_module_permissions` adds CRUD permission keys for every sidebar module. The User Management and Roles screen supports searchable account directories, account creation, individual role assignment, and module/data permission editing for each non-admin role.
- `GET /api/auth/me` includes the signed-in user's role permission keys. Non-admin users see only sidebar modules whose `module_<module_id>:read` permission is assigned to their role; direct module routes check the same permission.
- Standalone Field Officer Management and Buying Agent Management shortcuts are hidden from the sidebar; their directory records and APIs remain available through User Management and Roles.
- `GET /api/farmers/provinces` and `GET /api/farmers/provinces/:provinceId/chiefdoms` provide province-scoped registration lookups and allow farmer read or create permission. `GET /api/farmers` lists records; `POST /api/farmers` creates; `PUT /api/farmers/:farmerId` updates; and `DELETE /api/farmers/:farmerId` deletes. Each data operation requires its corresponding `module_farmer_management:read|create|update|delete` permission; administrators have full access.
- New farmer records start as pending. Admins open a farmer's full record before verifying or rejecting through `PUT /api/farmers/:farmerId/review`; rejection requires a reason. Editing a record resets it to pending so changed details must be reviewed again. Migration `007_farmer_verification` adds the status and review metadata. Users with both farmer read and create permissions, plus admins, can see rejection reasons; read-only users see the status without the reason.
- Farmer Management defaults to Eastern Province and loads chiefdoms when the province changes. Registration opens from the Add farmer button in a modal and retains the branded review step before submission. Verified records display the bold “Verified Cocoa Farmer” label. Chiefdom labels are seeded from geoBoundaries Sierra Leone ADM3 boundaries (2016, CC BY 4.0), mapped to provinces using district boundaries; see [geoBoundaries](https://www.geoboundaries.org/) for source data.
- Farmer profiles include District as well as province, chiefdom, and community. New registrations and edits require District; existing records may have no District until updated.
- Farm and GPS Mapping uses `GET /api/farms`, `POST /api/farms`, `PUT /api/farms/:farmId`, and `DELETE /api/farms/:farmId` with the matching `module_farm_gps_mapping:read|create|update|delete` permission. Farm IDs are generated by the database. Registration links an existing farmer, captures a separate farm latitude/longitude, a GPS boundary polygon, and photos, and submits the record as pending; the API calculates the saved area from its boundary coordinates. Farm edits reset verification to pending. Only admins can verify or reject farms through `PUT /api/farms/:farmId/review`; rejection requires a reason. Admins and users with farm read and create permissions can see rejection reasons.
- Cocoa Purchasing uses `GET /api/cocoa-purchases`, `POST /api/cocoa-purchases`, `PUT /api/cocoa-purchases/:purchaseId`, and `DELETE /api/cocoa-purchases/:purchaseId`; each requires the corresponding `module_cocoa_purchasing:read|create|update|delete` permission. Transaction IDs are database-generated. Purchase records link to a farmer and, when available, that farmer's farm; users can register a missing farmer only with the separate Farmer Management create permission. A purchase stores the cost per kg, quantity, server-calculated total, optional fresh foreground GPS capture time and coordinates, 1–5 cocoa photos, and a payment method (Cash, Mobile Money via Africell or Orange, or Bank). Mobile Money and Bank require an uploaded payment-proof image. Edits reset records to pending; verified transactions cannot be edited or deleted. Only admins may review a purchase through `PUT /api/cocoa-purchases/:purchaseId/review`; rejection requires a reason.
- Inventory Management exposes verified purchase receipts through `GET /api/inventory` and requires `module_inventory_management:read`. Admin verification generates a unique receipt number and creates the inventory receipt in the same database transaction as the verification, so rejected and pending purchases never enter inventory. Verified receipts can be exported as a PDF from the purchase details or inventory view. The inventory view includes verified quantity, purchase cost, payment details and proof, farmer/farm links, GPS, timestamps, and purchase photos.
- Product Management uses `GET /api/products`, `GET /api/products/inventory-sources`, and `POST /api/products` with `module_product_management:read|create`; availability updates require `module_product_management:update`. Product IDs are generated by the database. Staff can create a listing from a verified purchase receipt (reusing its cocoa photo and District/chiefdom/community origin) or upload a product photo for a manual listing. Pending/approved listings reserve source quantity; rejecting a listing releases that quantity. Only admins can approve or reject submissions through `PUT /api/products/:productId/review`.
- The public Marketplace is available at `/marketplace` and through the sign-in screen. Its catalogue displays two products per row and supports search plus latest, yesterday, this-week, district, chiefdom, and community filters. `GET /api/marketplace/products` exposes only approved products marked available, with their photo, price, remaining quantity, recorded origin, and listing timestamp; it omits private purchase identifiers. Registered `user` accounts can manage private favourites and cart items through `/api/marketplace/favorites` and `/api/marketplace/cart`, save a theme preference through `/api/marketplace/preferences`, and checkout through `POST /api/marketplace/cart/checkout`. `GET /api/marketplace/orders/history` returns only the signed-in customer’s orders and unread status decisions; `PUT /api/marketplace/orders/history/read` marks those decisions as read. Checkout creates pending order requests atomically and clears the cart; it does not reserve stock or collect payment. Direct order requests remain available through `POST /api/marketplace/orders`.
- Registered Marketplace users can update their name and registered contact through `PUT /api/auth/profile` (contact changes require the current password), upload a profile photo through `PUT /api/auth/profile/photo` after using `POST /api/media/profile/upload`, and change their password through `PUT /api/auth/password`. Profile image uploads require authentication and use the `gocofa/user-profiles` Cloudinary folder.
- Order Management is permission-gated by `module_order_management:read` and `module_order_management:update`. Staff with read access can view request and buyer details; reviewers can confirm or reject pending requests. Rejections require a reason. Confirmation rechecks current stock and deducts it atomically, while out-of-stock requests remain pending for staff to reject or resolve; the flow does not collect payment.
- Loan Management uses `module_loan_management:read|create|update|delete`. Staff with read access can review applications and private documents; create access submits applications, update access approves or rejects applications and records repayments, and delete access removes drafts only. Applications support individual or group farmers, national or voter ID evidence, and uploaded or in-app-drawn signatures for each borrower and one guarantor. Group principal is split equally down to cents. Approval generates equal monthly installments using reducing-balance interest at the entered monthly rate; each farmer must pay installments in order. A schedule PDF is available only after approval. ID and signature files are stored as private database blobs and are never placed in Cloudinary.
- Loan APIs include `GET /api/loans/farmers?search=...`, `GET` and `POST /api/loans/applications`, `GET /api/loans/applications/:id`, `POST /api/loans/applications/:id/documents`, separate `POST` routes for `/submit`, `/approve`, and `/reject`, `POST /api/loans/applications/:id/installments/:installmentId/pay`, `GET /api/loans/applications/:id/schedule.pdf`, and `GET /api/loans/documents/:documentId`. Document downloads require loan read access; upload limits are 5 MB per file.
- Farmer, Farm, Cocoa Purchasing, Inventory, and Product Management screens include permission-gated, database-backed summary statistics and six-month charts from `GET /api/analytics/modules/{farmers|farms|cocoa-purchasing|inventory|products}`. Marketplace and user/role administration are excluded.
- Migrations `009_cocoa_purchasing_inventory`, `011_optional_purchase_gps`, `012_purchase_payment_and_receipts`, and `013_product_catalogue` create purchases, photos, inventory receipts, and product listings; migration 013 also adds the nullable farmer District field. Migrations `014_marketplace_order_requests` and `015_marketplace_order_review` add customer order requests, staff review, and fulfilled-stock tracking. Migration `016_marketplace_user_tools` adds profile photos, private favourites and cart storage, and per-user theme preferences. Migration `017_marketplace_order_notifications` tracks whether the customer has read an order status update. Migration `018_notifications_and_audit_logs` adds targeted/broadcast in-app alerts, per-account read state, API audit records, and default inbox-read access for agents and field officers. Migration `020_loan_management` adds loan applications, private borrower/guarantor documents, repayment schedules, and loan-management permissions. These migrations add `created_at`/`updated_at` tracking to existing application records, allow purchases without GPS, and add payment-proof and receipt-number fields. Database triggers maintain `updated_at` when existing records change. Purchase, inventory, product, Marketplace order, cart, and preference API records include timestamps.
- Farmer selection and optional farmer creation within farm registration use the separate `module_farmer_management:read` and `module_farmer_management:create` permissions. The app does not grant farmer access from farm permissions. Farmers without farmer read access cannot browse existing farmers; they can create and link one only when they have farmer create access.
- The mobile farm screen supports map-tap boundary points and foreground GPS capture. Expo Go can test the map without extra setup. A production Android binary using Google Maps needs a Maps SDK API key; set `GOOGLE_MAPS_ANDROID_API_KEY` in the build environment and rebuild. The dynamic Expo config adds the `react-native-maps` plugin only when this variable is set; restrict the key to your Android package and signing certificate, and do not commit it. The web map preview uses OpenStreetMap. Migrations `008_create_farms` and `010_add_farm_location` create the farm schema and persisted GPS location fields.
- Customer Management lists registered Marketplace customer accounts, summarizes their order activity, and provides each customer’s full order history to administrators. Report and Analytics is administrator-only and supports today, current week, month, year, and custom date ranges across the user, farmer, farm, field-officer, buying-agent, cocoa-purchasing, inventory, product, Marketplace, customer, order, and notification/audit modules. Single exports cover one module; batch exports combine selected modules into one branded PDF or an Excel workbook with a summary and one sheet per module. The notification/audit report includes in-app alerts, Marketplace order-status notifications, and successful API audit events.
- `POST /api/admin/reports` accepts `{"startDate":"YYYY-MM-DD","endDate":"YYYY-MM-DD","moduleIds":["farmer-management"],"format":"summary|pdf|xlsx"}`. It requires administrator access; dates are inclusive. Summary requests return per-module record counts, while PDF and Excel requests return the branded export files.
- `GET /api/admin/permissions` lists available permission keys.
- `GET /api/admin/roles` lists roles and their assigned permission keys.
- `PUT /api/admin/roles/:roleName/permissions` replaces a role's permissions, for example `{"permissions":["agents:read","field_officers:update"]}`.
- `GET /api/notifications` returns the signed-in account's private in-app alert inbox and unread count. `PUT /api/notifications/:notificationId/read` and `PUT /api/notifications/read` mark one or all of that account's alerts as read.
- Administrators can use `GET /api/admin/notification-recipients?search=...` to find accounts, `POST /api/admin/notifications` to send an in-app alert to all accounts or selected account IDs, `GET /api/admin/notifications` to review delivery/read counts, and `GET /api/admin/audit-logs` to search successful API changes. Agents and field officers with the `module_notifications_audit_logs:read` permission can access their own alert inbox; sending and audit-log access remain administrator-only.
- Successful mutating API requests record the actor, role, action, resource, response status, and changed field names. Passwords, tokens, file contents, and other sensitive values are not stored. Direct database changes are outside API audit coverage; alert delivery is in-app and does not send SMS, email, or push notifications.

The `admin` role cannot be modified through the API and retains full access. `user` accounts are restricted to the public Marketplace buyer experience and order-request flow. Agents and field officers have no CRUD permissions until an administrator assigns them.

### Cloudinary image uploads

Set `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` in `server/.env`. Keep these values on the server; never add the API secret to an `EXPO_PUBLIC_` variable. Farmer photos use `POST /api/media/upload`, farm photos use `POST /api/media/farms/upload`, and product photos use `POST /api/media/products/upload`; each requires its module create or update permission. Cocoa purchase photo uploads use `POST /api/media/purchases/upload`. The API signs and forwards images to separate `gocofa/farmers`, `gocofa/farms`, `gocofa/products`, and `gocofa/cocoa-purchases` folders (up to 10 MB), so mobile clients do not need direct Cloudinary network access. Matching `/signature` endpoints are available for authorized direct-upload clients.
