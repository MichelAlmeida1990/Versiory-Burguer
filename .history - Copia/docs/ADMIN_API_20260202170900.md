# Admin API (Products)

This document lists the server-side admin endpoints created to safely perform product mutations using the service-role Supabase client (`supabaseAdmin`).

## Endpoints

- POST /api/admin/products
  - Creates a product
  - Requires Authorization: `Bearer <access_token>`

- PUT /api/admin/products/:id
  - Updates a product
  - Requires Authorization: `Bearer <access_token>`

- DELETE /api/admin/products/:id
  - Deletes a product
  - Requires Authorization: `Bearer <access_token>`

- POST /api/admin/categories
  - Creates a category
  - Requires Authorization: `Bearer <access_token>`

- PUT /api/admin/categories/:id
  - Updates a category
  - Requires Authorization: `Bearer <access_token>`

- DELETE /api/admin/categories/:id
  - Deletes a category (the endpoint will disassociate products by setting `category_id = null` before deletion)
  - Requires Authorization: `Bearer <access_token>`

- PUT /api/admin/products/:id/options
  - Replaces/updates all product options and values for a given product (atomic near-reconciliation)
  - Requires Authorization: `Bearer <access_token>`

- DELETE /api/admin/product-options/:id
  - Deletes a product option and its values
  - Requires Authorization: `Bearer <access_token>`

- DELETE /api/admin/product-option-values/:id
  - Deletes a single product option value
  - Requires Authorization: `Bearer <access_token>`

## Authorization

- The endpoints validate the access token using `supabaseAdmin.auth.getUser(access_token)` and then check the user's role in the `user_profiles` table for `role === 'admin'`.
- Temporary default values are present for test/development when env vars are missing. In production ensure `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are set in your environment.

## Notes

- Token-based verification is implemented for now. Consider migrating to server session helpers (`@supabase/auth-helpers-nextjs`) and adding CSRF protections if required.
- All write operations are performed server-side via the service-role client to comply with RLS policies and avoid direct client mutations."}  ```