# MongoDB Schema Design — EPIC Medical Records System (Вариант 20)

## Обзор системы

Система управления медицинскими записями содержит три основные сущности:
- **User** — сотрудники (врачи, медсёстры, администраторы)
- **Patient** — пациенты клиники
- **MedicalRecord** — медицинские записи пациентов

---

## Коллекции MongoDB

### Коллекция `users`

```json
{
  "_id":          ObjectId,
  "login":        "dr.ivanov",
  "passwordHash": "$2b$10$...",
  "firstName":    "Иван",
  "lastName":     "Иванов",
  "role":         "doctor",
  "createdAt":    ISODate("2024-01-02T00:00:00Z")
}
```

| Поле           | Тип     | Ограничения                              |
|----------------|---------|------------------------------------------|
| `login`        | string  | уникальный, `^[a-z][a-z0-9._-]{2,29}$`  |
| `passwordHash` | string  | minLength: 10                            |
| `firstName`    | string  | minLength: 1, maxLength: 100             |
| `lastName`     | string  | minLength: 1, maxLength: 100             |
| `role`         | string  | enum: `doctor`, `nurse`, `admin`         |
| `createdAt`    | date    | —                                        |

---

### Коллекция `patients`

```json
{
  "_id":               ObjectId,
  "firstName":         "Алексей",
  "lastName":          "Фёдоров",
  "middleName":        "Иванович",
  "birthDate":         ISODate("1985-03-12T00:00:00Z"),
  "policyNumber":      "1234567890123456",
  "phone":             "+79001112233",
  "address": {
    "city":      "Москва",
    "street":    "ул. Ленина, 12",
    "apartment": "45"
  },
  "bloodType":          "A+",
  "allergies":          ["пенициллин"],
  "chronicConditions":  ["гипертония"],
  "registeredAt":       ISODate("2024-02-01T00:00:00Z")
}
```

| Поле                | Тип            | Ограничения                                  |
|---------------------|----------------|----------------------------------------------|
| `firstName`         | string         | minLength: 1, maxLength: 100                 |
| `lastName`          | string         | minLength: 1, maxLength: 100                 |
| `middleName`        | string         | maxLength: 100, опциональное                 |
| `birthDate`         | date           | обязательное                                 |
| `policyNumber`      | string         | уникальный, `^[0-9]{16}$`                    |
| `phone`             | string         | `^\+7[0-9]{10}$`                             |
| `address`           | object         | **embedded**, всегда читается вместе         |
| `bloodType`         | string         | enum: `A+`, `A-`, `B+`, `B-`, `AB+`, `AB-`, `O+`, `O-` |
| `allergies`         | array[string]  | список аллергий, может быть пустым           |
| `chronicConditions` | array[string]  | список хронических заболеваний               |

---

### Коллекция `records`

```json
{
  "_id":      ObjectId,
  "patientId": ObjectId,
  "patientSnapshot": {
    "firstName":  "Алексей",
    "lastName":   "Фёдоров",
    "middleName": "Иванович"
  },
  "doctorId":   ObjectId,
  "doctorName": "Иван Иванов",
  "date":       ISODate("2026-01-10T00:00:00Z"),
  "diagnosis":  "ОРВИ",
  "treatment":  "Постельный режим, обильное питьё",
  "notes":      "Повторный приём через 5 дней",
  "vitals": {
    "bloodPressure": "120/80",
    "temperature":   38.5,
    "pulse":         88
  },
  "attachments": ["scan_20260110.pdf"],
  "createdAt":   ISODate("2026-01-10T00:00:00Z"),
  "updatedAt":   ISODate("2026-01-10T00:00:00Z")
}
```

| Поле              | Тип            | Ограничения                                   |
|-------------------|----------------|-----------------------------------------------|
| `patientId`       | ObjectId       | ссылка на `patients`, обязательное            |
| `patientSnapshot` | object         | **embedded** снимок ФИО пациента              |
| `doctorId`        | ObjectId       | ссылка на `users`, обязательное               |
| `doctorName`      | string         | **embedded** имя врача для быстрого отображения |
| `date`            | date           | дата осмотра                                  |
| `diagnosis`       | string         | minLength: 1, maxLength: 500                  |
| `treatment`       | string         | minLength: 1, maxLength: 2000                 |
| `notes`           | string         | maxLength: 5000, опциональное                 |
| `vitals`          | object         | **embedded**, показатели жизнедеятельности    |
| `vitals.temperature` | double      | min: 30.0, max: 45.0 (°C)                     |
| `vitals.pulse`    | double         | min: 30, max: 250 (уд/мин)                    |
| `attachments`     | array[string]  | имена прикреплённых файлов                    |

---

## Обоснование Embedded vs References

### `address` в `patients` → **Embedded**

Адрес — неотъемлемая часть данных пациента. Он всегда отображается вместе с именем, датой рождения и полисом. Адрес не является самостоятельной сущностью, никогда не запрашивается отдельно и меняется редко. Embedding устраняет второй запрос при каждом чтении профиля пациента.

### `allergies`, `chronicConditions` → **Embedded Arrays**

Простые списки строк, неотделимые от пациента. Количество элементов заведомо невелико (< 20). Используются при каждом просмотре карточки — нет смысла выносить в отдельную коллекцию. Поддерживают операторы `$push`, `$pull`, `$addToSet` для удобного изменения.

### `vitals` в `records` → **Embedded Object**

Показатели жизнедеятельности (давление, температура, пульс) всегда запрашиваются вместе с записью, никогда не имеют независимого жизненного цикла. Структура фиксированная и компактная — идеально для встраивания.

### `patientSnapshot` в `records` → **Embedded (денормализация)**

При отображении журнала записей требуется показывать ФИО пациента. Вместо `$lookup` к коллекции `patients` при каждом запросе, ключевые поля дублируются прямо в документе записи. ФИО меняется крайне редко; при изменении можно обновить снимок.

**Трейдоф:** небольшое дублирование данных VS отсутствие JOIN-запросов при чтении (что критично для высоконагруженных систем).

### `patientId` в `records` → **Reference**

Полные данные пациента (адрес, анализы, аллергии) — независимая сущность с собственным жизненным циклом. Один пациент может иметь сотни записей — хранение полного документа в каждой привело бы к огромной избыточности и усложнило бы обновление данных пациента. Reference обеспечивает консистентность: при изменении пациента обновляется один документ.

### `doctorId` в `records` → **Reference**

Врач — независимая сущность: один создаёт записи для множества пациентов. При изменении данных врача (смена фамилии, роли) обновляется только один документ в `users`, а не тысячи записей. Reference — единственно правильный выбор для связи «один ко многим» с изменяемыми данными.

### `doctorName` в `records` → **Embedded string (денормализация)**

Имя врача нужно при каждом отображении записи. Денормализация этого поля позволяет читать записи без `$lookup`. Аналогично `patientSnapshot` — трейдоф оправдан для read-heavy нагрузки.

### Записи вынесены в отдельную коллекцию (НЕ embedded в `patients`)

Встраивание массива записей в документ пациента неприемлемо по трём причинам:
1. **Лимит 16 МБ** на документ MongoDB — пациент с долгой историей болезни выйдет за этот лимит.
2. **Независимые запросы** — записи нужно искать по `doctorId`, фильтровать по диагнозу, дате; при встраивании все эти запросы потребовали бы `$unwind`.
3. **Производительность записи** — добавление каждой записи означало бы `$push` к документу пациента, что увеличивает его размер и вызывает перемещение документа на диске.

---

## Индексы

```javascript
// users
db.users.createIndex({ login: 1 }, { unique: true })
db.users.createIndex({ lastName: 1, firstName: 1 })

// patients
db.patients.createIndex({ policyNumber: 1 }, { unique: true })
db.patients.createIndex({ lastName: 1, firstName: 1, middleName: 1 })

// records
db.records.createIndex({ patientId: 1, date: -1 })   // история записей пациента
db.records.createIndex({ doctorId: 1 })               // записи конкретного врача
db.records.createIndex({ date: -1 })                  // сортировка по дате
```
