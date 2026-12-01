# GOCOFA Mobile Application

GOCOFA is a mobile-first application for farmer and agricultural operations in Sierra Leone.

## Platform overview

- **Mobile and web client:** Expo SDK 58, React Native 0.88, TypeScript, and Expo Router. The shared client targets iOS and Android, with a web build configured through React Native Web.
- **API:** A Node.js and Express 5 REST API lives in `server/`.
- **Data and access control:** PostgreSQL stores application data. The API uses JWT authentication and role/module permissions.
- **Image storage:** The API signs and forwards farmer photo uploads to Cloudinary; Cloudinary secrets stay on the server.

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

`EXPO_PUBLIC_API_URL` defaults to `http://localhost:3001` for the iOS simulator. `app.json` allows local networking for the simulator's HTTP API connection; rebuild the iOS development app after changing this native setting. For a physical device, set the API URL to the development computer's LAN address. The API accepts Sierra Leone phone numbers in `+232` format.

Password reset uses Resend. Set `RESEND_API_KEY` and a verified `RESEND_FROM_EMAIL` in `server/.env`, then apply the migrations with `npm run migrate`. Reset links open the app's `gocofa://reset-password` route and expire after 30 minutes. Users signing in with a phone number can request a link by entering the email address associated with their account; phone-only accounts without an email cannot receive email resets.

Run API validation tests with `cd server && npm test`.

The API uses Redis to cache permission-checked farm, farmer, province, chiefdom, and admin GET responses for up to 30 seconds. Cache keys are isolated by user; successful writes invalidate cached responses. Redis stores only disposable cache entries, not application records.

## Continuous integration

GitHub Actions (`.github/workflows/ci.yml`) and Jenkins (`Jenkinsfile`) run the same checks on Node.js 22: install dependencies from each lockfile, type-check the client, and run the API test suite. These CI jobs do not build or sign iOS/Android binaries, deploy the API, or require database or Cloudinary credentials.

For Jenkins, configure a Linux agent with Node.js 22 and npm available on `PATH`, then create a Pipeline job that loads this repository's `Jenkinsfile`. GitHub Actions runs on pushes and pull requests targeting `main`.

### Role permissions

Migration `004_create_permissions` seeds CRUD permissions for `users`, `agents`, and `field_officers`. The `admin` role receives the full seeded permission set; other roles start with no permissions.

After creating a user account, promote the chosen first administrator directly in PostgreSQL:

```sql
UPDATE users
SET role_id = (SELECT id FROM roles WHERE name = 'admin')
WHERE email = LOWER('admin@example.com')
RETURNING id;
```

Confirm exactly one account was updated. Admin-only endpoints accept a bearer token:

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
- Farm and GPS Mapping uses `GET /api/farms`, `POST /api/farms`, `PUT /api/farms/:farmId`, and `DELETE /api/farms/:farmId` with the matching `module_farm_gps_mapping:read|create|update|delete` permission. Farm IDs are generated by the database. Registration links an existing farmer, captures a GPS polygon and photos, and submits the record as pending; the API calculates the saved area from its boundary coordinates. Farm edits reset verification to pending. Only admins can verify or reject farms through `PUT /api/farms/:farmId/review`; rejection requires a reason. Admins and users with farm read and create permissions can see rejection reasons.
- Farmer selection and optional farmer creation within farm registration use the separate `module_farmer_management:read` and `module_farmer_management:create` permissions. The app does not grant farmer access from farm permissions. Farmers without farmer read access cannot browse existing farmers; they can create and link one only when they have farmer create access.
- The mobile farm screen supports map-tap boundary points and foreground GPS capture. Expo Go can test the map without extra setup. A production Android binary using Google Maps needs a Maps SDK API key; set `GOOGLE_MAPS_ANDROID_API_KEY` in the build environment and rebuild. The dynamic Expo config adds the `react-native-maps` plugin only when this variable is set; restrict the key to your Android package and signing certificate, and do not commit it. On web, GPS point capture is available but the interactive map preview is mobile-only. Migration `008_create_farms` creates the farm and photo tables.
- Cocoa Purchasing, Inventory Management, Product Management, Market Place, Customer Management, Order Management, Report and Analytics, and Notifications & Audit Logs remain placeholders until their workflows are implemented.
- `GET /api/admin/permissions` lists available permission keys.
- `GET /api/admin/roles` lists roles and their assigned permission keys.
- `PUT /api/admin/roles/:roleName/permissions` replaces a role's permissions, for example `{"permissions":["agents:read","field_officers:update"]}`.

The `admin` role cannot be modified through the API and retains full access. Agents, field officers, and users have no CRUD permissions until an administrator assigns them.

### Cloudinary image uploads

Set `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` in `server/.env`. Keep these values on the server; never add the API secret to an `EXPO_PUBLIC_` variable. Farmer photos use `POST /api/media/upload` and require farmer create or update permission; farm photos use `POST /api/media/farms/upload` and require farm create or update permission. The API signs and forwards images to separate `gocofa/farmers` and `gocofa/farms` folders (up to 10 MB), so mobile clients do not need direct Cloudinary network access. Matching `/signature` endpoints are available for authorized direct-upload clients.
