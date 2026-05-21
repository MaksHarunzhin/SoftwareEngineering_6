# Event-Driven Architecture — EPIC Medical Records System

## 1. Анализ событий в системе

### Система
Сущности: **User** (пользователь/врач), **Patient** (пациент), **MedicalRecord** (медицинская запись).

### Команды и порождаемые события

| Команда (Command)       | Событие (Event)             | Инициатор           |
|-------------------------|-----------------------------|---------------------|
| `RegisterUser`          | `user.registered`           | HTTP POST /users    |
| `RegisterPatient`       | `patient.registered`        | HTTP POST /patients |
| `CreateMedicalRecord`   | `medical_record.created`    | HTTP POST /records  |
| `AddRecordToPatient`    | `patient.record_added`      | HTTP POST /patients/{id}/records |

### Сервисы-получатели событий

| Событие                   | Получатели                                        |
|---------------------------|---------------------------------------------------|
| `user.registered`         | AuditService                                      |
| `patient.registered`      | NotificationService, AuditService                 |
| `medical_record.created`  | NotificationService, AuditService, CacheService   |
| `patient.record_added`    | NotificationService, AuditService, CacheService   |

---

## 2. Архитектура Event-Driven системы

Три сервиса — **UserService**, **PatientService** и **RecordsService** — выступают производителями событий. После каждой успешной write-операции сервис публикует JSON-сообщение в RabbitMQ exchange `epic.events` (тип `topic`, durable) с соответствующим routing key.

RabbitMQ маршрутизирует сообщения в три durable-очереди по binding-правилам: `epic.audit` получает все события (binding `#`), `epic.notifications` — события с ключами `patient.*` и `medical_record.*`, `epic.cache` — те же ключи для инвалидации кэша.

Очереди потребляются тремя независимыми сервисами: **AuditService** пишет полный аудит-лог, **NotificationService** отправляет уведомления врачам и администраторам, **CacheService** инвалидирует соответствующие Redis-ключи (`record:{id}`, `patient:{id}:records`).

### Производители событий (Event Producers)

- **UserService** — публикует `user.registered` при успешной регистрации пользователя
- **PatientService** — публикует `patient.registered` при регистрации пациента
- **RecordsService** — публикует `medical_record.created` и `patient.record_added` при создании записи

### Потребители событий (Event Consumers)

- **AuditService** — подписан на все события (`#`), пишет полный аудит-лог
- **NotificationService** — подписан на `patient.*` и `medical_record.*`, отправляет уведомления
- **CacheService** — подписан на `medical_record.*` и `patient.*`, инвалидирует Redis-кэш

---

## 3. Взаимодействие через брокер сообщений

### Выбор брокера: RabbitMQ

**Обоснование:** Медицинская система имеет ограниченный масштаб событий (~сотни в секунду), требует надёжной доставки и простой маршрутизации. RabbitMQ покрывает эти требования без избыточной сложности Kafka.

### Конфигурация Exchange

```
Exchange: epic.events
Type:     topic
Durable:  true
```

### Routing Keys и очереди

| Routing Key               | Описание                              | Очереди-получатели                       |
|---------------------------|---------------------------------------|------------------------------------------|
| `user.registered`         | Новый пользователь                    | epic.audit                               |
| `patient.registered`      | Новый пациент                         | epic.audit, epic.notifications           |
| `medical_record.created`  | Создана медицинская запись            | epic.audit, epic.notifications, epic.cache |
| `patient.record_added`    | Запись добавлена к пациенту          | epic.audit, epic.notifications, epic.cache |

### Формат сообщения (JSON)

```json
{
  "event_type":     "medical_record.created",
  "timestamp":      "2026-05-20T10:30:00+00:00",
  "correlation_id": "550e8400-e29b-41d4-a716-446655440000",
  "source":         "epic-system",
  "data": {
    "record_id":  101,
    "patient_id": 42,
    "doctor_id":  1,
    "date":       "2026-05-20",
    "diagnosis":  "J06.9 — Острая инфекция верхних дыхательных путей",
    "treatment":  "Амоксициллин 500 мг 3 раза в сутки, 7 дней",
    "notes":      "Температура 38.2"
  }
}
```

### Гарантии доставки

**Выбрано: at-least-once**

Обоснование: В медицинской системе важнее не потерять событие, чем обработать его ровно один раз. Идемпотентность достигается проверкой `correlation_id` на стороне потребителя.

Реализация:
- `delivery_mode=2` — сообщения персистентны (не теряются при перезапуске RabbitMQ)
- `basic_ack` — подтверждение только после успешной обработки
- `prefetch_count=1` — потребитель берёт следующее сообщение только после подтверждения текущего

---

## 4. Паттерн CQRS

В EPIC системе чтение значительно превышает запись (врачи многократно просматривают историю пациента, создают записи реже). Это классический случай для CQRS.

### Разделение операций

#### Write Side (Commands)

| Команда                 | Обработчик          | Хранилище | Действие после записи              |
|-------------------------|---------------------|-----------|------------------------------------|
| `RegisterUser`          | UserService POST    | PostgreSQL | Публикует `user.registered`        |
| `RegisterPatient`       | PatientService POST | PostgreSQL | Публикует `patient.registered`     |
| `CreateMedicalRecord`   | RecordsService POST | PostgreSQL | Публикует `medical_record.created` |
| `AddRecordToPatient`    | PatientRecordsHandler POST | PostgreSQL | Публикует `patient.record_added` |

#### Read Side (Queries)

| Запрос                        | Обработчик                   | Хранилище         | Кэш     |
|-------------------------------|------------------------------|-------------------|---------|
| `GetPatientById`              | PatientByIdHandler GET       | PostgreSQL        | Redis   |
| `GetPatientRecords`           | PatientRecordsHandler GET    | PostgreSQL        | Redis   |
| `GetRecordById`               | RecordByIdHandler GET        | PostgreSQL        | Redis   |
| `SearchPatients`              | PatientsHandler GET ?name=   | PostgreSQL        | —       |
| `GetUsers`                    | UsersHandler GET             | PostgreSQL        | —       |

Текущая реализация в `RecordHandlers.cpp` уже выполняет инвалидацию кэша синхронно (строки 94-96, 218). В Event-Driven архитектуре это переносится на асинхронного CacheService-потребителя.
