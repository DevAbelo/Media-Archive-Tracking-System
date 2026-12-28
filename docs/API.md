# REST API reference

Base URL locally: http://127.0.0.1:5000/api.

Login returns `{token,user}`. Send `Authorization: Bearer YOUR_TOKEN` with every subsequent request. JSON bodies use Content-Type: application/json. Errors use `{message}`. The token expires in eight hours.

| Method              | Path                            | Access / result                                                         |
| ------------------- | ------------------------------- | ----------------------------------------------------------------------- |
| GET                 | /health                         | Public liveness check                                                   |
| POST                | /auth/login                     | Email/password; returns token/user                                      |
| POST                | /auth/logout                    | Revoke current session; 204                                             |
| GET                 | /auth/me                        | Current active user                                                     |
| GET                 | /dashboard                      | Counts, storage summary and recent drives; active user count admin-only |
| GET                 | /projects                       | Paginated `{items,total,page,limit}`                                    |
| POST                | /projects                       | Any staff role; creator is taken from authenticated user                |
| GET                 | /projects/:id                   | Authenticated project details and locations/tags                        |
| PATCH               | /projects/:id                   | Admin or creator; update supplied metadata/locations/tags atomically    |
| DELETE              | /projects/:id                   | Admin; removes database record and thumbnail, not physical media        |
| POST                | /projects/:id/thumbnail         | Admin/creator; multipart field `thumbnail`                              |
| GET                 | /projects/:id/thumbnail         | Authenticated image response                                            |
| DELETE              | /projects/:id/thumbnail         | Admin/creator; 204                                                      |
| GET                 | /storage-devices                | All registered drives and project counts                                |
| GET                 | /storage-devices/:id            | One drive                                                               |
| POST                | /storage-devices                | Admin; create a storage device                                          |
| PATCH               | /storage-devices/:id            | Admin; update supplied device fields                                    |
| DELETE              | /storage-devices/:id            | Admin; referenced devices cannot be deleted                             |
| GET                 | /users                          | Admin; no password hashes returned                                      |
| POST                | /users                          | Admin; create user with password                                        |
| PATCH               | /users/:id                      | Admin; edit/reset/deactivate; no self-demotion/deactivation             |
| GET                 | /tags, /event-types             | Any authenticated user                                                  |
| POST / PUT / DELETE | /tags[/:id], /event-types[/:id] | Admin; labels in use cannot be deleted                                  |

Locations are edited as part of the project payload, not through separate location endpoints; this preserves the one-primary rule atomically.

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
    },
    {
      "storage_device_id": 2,
      "folder_path": "Backup/2026/Abel_Hana",
      "copy_type": "backup"
    }
  ]
}
```

Use actual IDs returned by your catalog endpoints. Example IDs are illustrative.

## Search

`GET /projects?q=Abel&event_type_id=1&storage_device_id=2&tag_id=1&type=HDD&status=active&from=2026-01-01&to=2026-12-31&page=1&limit=20`

All filters optional. Date range refers to event_date. Status/type refer to the matching device. Multiple location filters must match the same location. Results include both project locations; EXISTS subqueries avoid duplicate projects. Text search treats SQL wildcard characters literally and uses parameterized queries.

## Device payload

`name`, `type` (HDD/SSD), `capacity` (integer bytes), `used_space` (integer bytes), `status` (active/inactive/maintenance), `serial_number`, `notes`.

## User payload

`name`, `email`, `role` (admin/cinematographer/editor), `is_active` (boolean), `password` (required on create; omit on update to retain). A password reset revokes all that user's sessions.

## Status codes

200 successful read/update/login; 201 created; 204 deleted/logged out; 400 validation; 401 authentication; 403 authorization; 404 absent record; 409 duplicate or relational conflict; 413 oversized JSON; 429 throttled; 500 unexpected error.
