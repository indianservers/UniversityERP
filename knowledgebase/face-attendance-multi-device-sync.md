# Face Attendance Multi-Device Sync

This feature makes the server the central source of truth for:

- attendance logs
- registered face embeddings

## Base URL

Default local backend base:

- `http://127.0.0.1:8000/api`

If the backend is hosted elsewhere, replace the host and port with the deployed API address.

## Endpoint

`POST /api/face-attendance/sync`

### Headers

- `Content-Type: application/json`
- `X-Facial-Attendance-Token: <string>` optional

## Request Shape

```json
{
  "records": [
    {
      "student_id": "STU001",
      "student_name": "Aarav Kumar",
      "attendance_time": "2023-10-27T10:30:00Z",
      "device_id": "phone-hash",
      "device_name": "Teacher Mobile",
      "latitude": 22.1234,
      "longitude": 88.4567,
      "gps_accuracy_meters": 8.5,
      "location_text": "Gate A",
      "confidence_score": 0.95,
      "event_id": "evt-001",
      "source": "android_face_app",
      "remarks": ""
    }
  ],
  "users": [
    {
      "id": "STU001",
      "name": "Aarav Kumar",
      "face_embeddings": [0.12, -0.45, 0.89]
    }
  ]
}
```

## Response Shape

```json
{
  "status": "success",
  "message": "Sync complete.",
  "received": 1,
  "users_received": 1,
  "all_users": []
}
```

## Storage Notes

- Attendance rows are deduped by `event_id` when present.
- Face embeddings are stored as JSON text in `face_attendance_users.face_embeddings`.
- Timestamps are normalized to UTC before being stored.

## API Reference

### 1. Sync attendance and face users

- `POST http://127.0.0.1:8000/api/face-attendance/sync`
- Purpose: sync attendance logs and the local face registry from multiple mobile devices.
- Header: `X-Facial-Attendance-Token: <string>` optional

### 2. Sync status

- `GET http://127.0.0.1:8000/api/face-attendance/status`
- Purpose: returns counts for stored attendance records, daily marks, devices, and face users.

### 3. Attendance records list

- `GET http://127.0.0.1:8000/api/face-attendance/records`
- Query params:
  - `attendance_date`
  - `student_id`
  - `device_id`
  - `limit`
- Purpose: fetch recent synced attendance logs for review or debugging.

### 4. Remove a registered face

- `DELETE http://127.0.0.1:8000/api/face-attendance/users/{person_id}`
- Access: ERP admin session required.
- Purpose: removes the person's face template from the server registry.
- Attendance records are retained.
- The removal is written to `face_attendance_audit_log` as `face_registry_removed`.

## Sync Flow

1. Validate the optional `X-Facial-Attendance-Token`.
2. Save attendance `records` into the central attendance tables.
3. Upsert `users` into the shared face registry table.
4. Return the master `all_users` list so every device can refresh its local database.

After an administrator removes a face, Android devices should treat the next
server `all_users` response or bootstrap registry as authoritative and remove
local templates that are no longer present.
