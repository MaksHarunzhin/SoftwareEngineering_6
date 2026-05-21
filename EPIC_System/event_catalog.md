# Event Catalog — EPIC Medical Records System

---

## user.registered

**Описание:** Новый пользователь (врач/администратор) зарегистрирован в системе.

**Routing Key:** `user.registered`

### Payload

```json
{
  "event_type":     "user.registered",
  "timestamp":      "2026-05-20T10:00:00+00:00",
  "correlation_id": "550e8400-e29b-41d4-a716-446655440000",
  "source":         "epic-system",
  "data": {
    "user_id":    1,
    "login":      "dr.smith",
    "first_name": "John",
    "last_name":  "Smith",
    "role":       "doctor"
  }
}
```

| Поле              | Тип    | Обязательное | Описание                         |
|-------------------|--------|:------------:|----------------------------------|
| `event_type`      | string | ✓            | Тип события                      |
| `timestamp`       | string | ✓            | ISO 8601 UTC                     |
| `correlation_id`  | string | ✓            | UUID v4, для идемпотентности     |
| `source`          | string | ✓            | Идентификатор системы-источника  |
| `data.user_id`    | int    | ✓            | ID пользователя в PostgreSQL     |
| `data.login`      | string | ✓            | Логин пользователя               |
| `data.first_name` | string | ✓            | Имя                              |
| `data.last_name`  | string | ✓            | Фамилия                          |
| `data.role`       | string | ✓            | Роль: `doctor`, `admin`, `nurse` |

**Производитель:** `UserService` (HTTP POST /api/users/register)

**Потребители:**

| Потребитель  | Очередь      | Действие                          |
|--------------|--------------|-----------------------------------|
| AuditService | epic.audit   | Записывает событие в аудит-лог    |

**Гарантии доставки:** at-least-once  
**Очередь:** `epic.audit` (durable)  
**Идемпотентность:** проверка `correlation_id` на стороне AuditService

---

## patient.registered

**Описание:** Новый пациент зарегистрирован в системе.

**Routing Key:** `patient.registered`

### Payload

```json
{
  "event_type":     "patient.registered",
  "timestamp":      "2026-05-20T10:05:00+00:00",
  "correlation_id": "660e8400-e29b-41d4-a716-446655440001",
  "source":         "epic-system",
  "data": {
    "patient_id":    42,
    "first_name":    "Иван",
    "last_name":     "Иванов",
    "middle_name":   "Иванович",
    "birth_date":    "1980-05-15",
    "policy_number": "1234567890",
    "phone":         "+79001234567"
  }
}
```

| Поле                 | Тип    | Обязательное | Описание                         |
|----------------------|--------|:------------:|----------------------------------|
| `data.patient_id`    | int    | ✓            | ID пациента в PostgreSQL         |
| `data.first_name`    | string | ✓            | Имя                              |
| `data.last_name`     | string | ✓            | Фамилия                          |
| `data.middle_name`   | string |              | Отчество                         |
| `data.birth_date`    | string | ✓            | Дата рождения ISO 8601           |
| `data.policy_number` | string |              | Номер медицинского полиса        |
| `data.phone`         | string |              | Телефон                          |

**Производитель:** `PatientService` (HTTP POST /api/patients)

**Потребители:**

| Потребитель         | Очередь            | Действие                                      |
|---------------------|--------------------|-----------------------------------------------|
| AuditService        | epic.audit         | Записывает событие в аудит-лог                |
| NotificationService | epic.notifications | Уведомляет администратора о новом пациенте    |

**Гарантии доставки:** at-least-once  
**Очереди:** `epic.audit`, `epic.notifications` (обе durable)

---

## medical_record.created

**Описание:** Врач создал новую медицинскую запись для пациента.

**Routing Key:** `medical_record.created`

### Payload

```json
{
  "event_type":     "medical_record.created",
  "timestamp":      "2026-05-20T11:30:00+00:00",
  "correlation_id": "770e8400-e29b-41d4-a716-446655440002",
  "source":         "epic-system",
  "data": {
    "record_id":  101,
    "patient_id": 42,
    "doctor_id":  1,
    "date":       "2026-05-20",
    "diagnosis":  "J06.9 — Острая инфекция верхних дыхательных путей",
    "treatment":  "Амоксициллин 500 мг 3 раза в сутки, 7 дней",
    "notes":      "Температура 38.2, жалобы на боль в горле"
  }
}
```

| Поле              | Тип    | Обязательное | Описание                         |
|-------------------|--------|:------------:|----------------------------------|
| `data.record_id`  | int    | ✓            | ID записи в PostgreSQL           |
| `data.patient_id` | int    | ✓            | ID пациента                      |
| `data.doctor_id`  | int    | ✓            | ID врача                         |
| `data.date`       | string | ✓            | Дата приёма ISO 8601             |
| `data.diagnosis`  | string | ✓            | Диагноз                          |
| `data.treatment`  | string |              | Назначенное лечение              |
| `data.notes`      | string |              | Дополнительные заметки врача     |

**Производитель:** `RecordsService` (HTTP POST /api/records или POST /api/patients/{id}/records)

**Потребители:**

| Потребитель         | Очередь            | Действие                                                            |
|---------------------|--------------------|---------------------------------------------------------------------|
| AuditService        | epic.audit         | Записывает событие в аудит-лог                                      |
| NotificationService | epic.notifications | Уведомляет пациента (если есть email/push) о новой записи           |
| CacheService        | epic.cache         | Инвалидирует Redis-ключи `record:{id}` и `patient:{id}:records`     |

**Гарантии доставки:** at-least-once  
**Очереди:** `epic.audit`, `epic.notifications`, `epic.cache` (все durable)  
**Критичность:** высокая — потеря события может привести к показу устаревших данных пациенту

---

## patient.record_added

**Описание:** Медицинская запись успешно связана с конкретным пациентом через маршрут `/patients/{id}/records`.

**Routing Key:** `patient.record_added`

### Payload

```json
{
  "event_type":     "patient.record_added",
  "timestamp":      "2026-05-20T11:30:05+00:00",
  "correlation_id": "880e8400-e29b-41d4-a716-446655440003",
  "source":         "epic-system",
  "data": {
    "patient_id": 42,
    "record_id":  101,
    "doctor_id":  1,
    "added_at":   "2026-05-20T11:30:05+00:00"
  }
}
```

| Поле              | Тип    | Обязательное | Описание                         |
|-------------------|--------|:------------:|----------------------------------|
| `data.patient_id` | int    | ✓            | ID пациента                      |
| `data.record_id`  | int    | ✓            | ID привязанной записи            |
| `data.doctor_id`  | int    | ✓            | ID врача, выполнившего привязку  |
| `data.added_at`   | string | ✓            | Время привязки ISO 8601          |

**Производитель:** `RecordsService` (HTTP POST /api/patients/{id}/records)

**Потребители:**

| Потребитель         | Очередь            | Действие                                                      |
|---------------------|--------------------|---------------------------------------------------------------|
| AuditService        | epic.audit         | Записывает событие в аудит-лог                                |
| NotificationService | epic.notifications | Уведомляет лечащего врача об обновлении истории пациента      |
| CacheService        | epic.cache         | Инвалидирует Redis-ключ `patient:{id}:records`                |

**Гарантии доставки:** at-least-once  
**Очереди:** `epic.audit`, `epic.notifications`, `epic.cache` (все durable)

---

## Очереди и bindings

| Очередь             | Binding Keys                               | Потребитель         |
|---------------------|--------------------------------------------|---------------------|
| `epic.audit`        | `#`                                        | AuditService        |
| `epic.notifications`| `patient.*`, `medical_record.*`            | NotificationService |
| `epic.cache`        | `medical_record.*`, `patient.*`            | CacheService        |
