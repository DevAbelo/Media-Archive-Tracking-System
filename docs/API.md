# REST API reference

Base URL locally: http://127.0.0.1:5000/api.

## Authentication

Authentication uses an HttpOnly session cookie.

The login endpoint returns the authenticated user and a CSRF token.
The JWT session token is stored in an HttpOnly cookie and is not exposed
to JavaScript.

The browser must send credentials with API requests.

Unsafe methods (POST, PUT, PATCH and DELETE) require the
`X-CSRF-Token` header. The value must match the CSRF cookie.

The session expires after 30 minutes.

### Authentication endpoints

| Method | Path         | Purpose                               |
| ------ | ------------ | ------------------------------------- |
| GET    | /auth/csrf   | Obtain CSRF token                     |
| POST   | /auth/login  | Authenticate using email and password |
| GET    | /auth/me     | Retrieve current authenticated user   |
| POST   | /auth/logout | Revoke current session                |

Login response:

```json
{
  "csrfToken": "example-csrf-token",
  "user": {
    "id": 1,
    "name": "Administrator",
    "email": "admin@example.com",
    "role": "admin"
  }
}
```

## Authorization

- Administrators can edit all projects.
- Project creators can edit their own projects.
- Other staff can view projects but cannot edit projects created by others.
- Only administrators can manage users and storage devices.
- Only administrators can manage tags and event types.

## Project endpoints

| Method | Path                    | Access                           |
| ------ | ----------------------- | -------------------------------- |
| GET    | /projects               | Authenticated                    |
| POST   | /projects               | Authenticated staff              |
| GET    | /projects/:id           | Authenticated                    |
| PATCH  | /projects/:id           | Administrator or project creator |
| DELETE | /projects/:id           | Administrator                    |
| POST   | /projects/:id/thumbnail | Administrator or project creator |
| GET    | /projects/:id/thumbnail | Authenticated                    |
| DELETE | /projects/:id/thumbnail | Administrator or project creator |

## Storage device endpoints

| Method | Path                 | Access        |
| ------ | -------------------- | ------------- |
| GET    | /storage-devices     | Authenticated |
| GET    | /storage-devices/:id | Authenticated |
| POST   | /storage-devices     | Administrator |
| PATCH  | /storage-devices/:id | Administrator |
| DELETE | /storage-devices/:id | Administrator |

## User endpoints

| Method | Path                     | Access        |
| ------ | ------------------------ | ------------- |
| GET    | /users                   | Administrator |
| POST   | /users                   | Administrator |
| PATCH  | /users/:id               | Administrator |
| DELETE | /users/:id/reset-request | Administrator |

## Catalog endpoints

| Method | Path             | Access        |
| ------ | ---------------- | ------------- |
| GET    | /tags            | Authenticated |
| POST   | /tags            | Administrator |
| PUT    | /tags/:id        | Administrator |
| DELETE | /tags/:id        | Administrator |
| GET    | /event-types     | Authenticated |
| POST   | /event-types     | Administrator |
| PUT    | /event-types/:id | Administrator |
| DELETE | /event-types/:id | Administrator |

## Search

Example:

`GET /projects?q=Abel&event_type_id=1&storage_device_id=2&tag_id=1&type=HDD&status=active&from=2026-01-01&to=2026-12-31&page=1&limit=20`

All filters are optional.

## Project payload

```json
{
  "client_name": "Abel & Hana",
  "event_name": "Abel & Hana Wedding",
  "event_type_id": 1,
  "event_date": "2026-09-20",
  "description": "Wedding coverage",
  "notes": "Includes drone footage",
  "tag_ids": [1],
  "locations": [
    {
      "storage_device_id": 1,
      "folder_path": "Wedding/2026/Abel_Hana",
      "copy_type": "primary"
    }
  ]
}
```

## Status codes

- 200: Successful request
- 201: Record created
- 204: Record deleted or session logged out
- 400: Validation error
- 401: Authentication required or session expired
- 403: Permission or CSRF validation failed
- 404: Record not found
- 409: Duplicate or relational conflict
- 413: Request too large
- 429: Rate limit exceeded
- 500: Unexpected server error
