# EPIC Medical Records System

Система управления медицинскими записями на базе C++ (userver framework).  
Вариант #20 курса «Архитектура программных систем».

## Стек технологий

| Компонент       | Технология                  | Порт  |
|-----------------|-----------------------------|-------|
| API-сервер      | C++ userver framework       | 8080  |
| Основная БД     | PostgreSQL 15               | 5432  |
| Кэш             | Redis 7                     | 6379  |
| MongoDB API     | Node.js Express + MongoDB 7 | 3000  |
| Брокер событий  | RabbitMQ 3.13               | 5672 / 15672 |
| Swagger UI      | swaggerapi/swagger-ui       | 8081  |

---

## Быстрый старт через Docker

### Предварительные требования

- Docker Desktop 24+ (с поддержкой WSL2 на Windows)
- Docker Compose v2+
- Python 3.10+ (только для запуска producer/consumer)

### 1. Клонирование и сборка

```bash
git clone <your-repo-url>
cd HW_2/EPIC_System
```

### 2. Запуск всей инфраструктуры

```bash
docker compose up --build
```

Docker поднимет все сервисы в правильном порядке (PostgreSQL и RabbitMQ стартуют с healthcheck, остальные ждут их готовности).

Дождитесь в логах строки:
```
epic-system  | Starting server on port 8080
```

### 3. Проверка доступности сервисов

| Сервис              | URL                                      |
|---------------------|------------------------------------------|
| API (ping)          | http://localhost:8080/ping               |
| Swagger UI          | http://localhost:8081                    |
| RabbitMQ Management | http://localhost:15672 (epic_user / epic_pass) |
| MongoDB API         | http://localhost:3000                    |

### 4. Остановка

```bash
docker compose down
# Полная очистка включая volumes:
docker compose down -v
```

---

## API

### Аутентификация

Все защищённые эндпоинты требуют заголовок:
```
Authorization: Bearer <token>
```

Токен получается при логине (`POST /api/v1/auth/login`).

### Основные эндпоинты

#### Аутентификация
| Метод  | URL                        | Описание                        |
|--------|----------------------------|---------------------------------|
| POST   | /api/v1/auth/register      | Регистрация пользователя        |
| POST   | /api/v1/auth/login         | Авторизация, получение токена   |
| POST   | /api/v1/auth/logout        | Выход (инвалидация токена)      |
| GET    | /api/v1/users              | Поиск по логину или имени       |

#### Пациенты
| Метод  | URL                        | Описание                        |
|--------|----------------------------|---------------------------------|
| POST   | /api/v1/patients           | Регистрация пациента            |
| GET    | /api/v1/patients?name=     | Поиск по ФИО                    |
| GET    | /api/v1/patients/{id}      | Получение пациента по ID        |

#### Медицинские записи
| Метод  | URL                              | Описание                          |
|--------|----------------------------------|-----------------------------------|
| POST   | /api/v1/records                  | Создание записи                   |
| GET    | /api/v1/records?patient_id=      | Записи пациента                   |
| GET    | /api/v1/records/{id}             | Получение записи по ID            |
| POST   | /api/v1/patients/{id}/records    | Добавление записи к пациенту      |
| GET    | /api/v1/patients/{id}/records    | История записей пациента          |

### Полный тестовый сценарий (WSL / bash)

Выполните в терминале WSL или любом bash-совместимом окружении:

```bash
BASE=http://localhost:8080

# 1. Регистрация врача
curl -s -X POST $BASE/api/v1/auth/register \
  -H "Content-Type: application/json" \
  -d '{"login":"dr.smith","password":"secret","first_name":"John","last_name":"Smith","role":"doctor"}'

# 2. Логин и сохранение токена
TOKEN=$(curl -s -X POST $BASE/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"login":"dr.smith","password":"secret"}' \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['token'])")
echo "Token: $TOKEN"

# 3. Поиск пользователя по логину
curl -s "$BASE/api/v1/users?login=dr.smith" \
  -H "Authorization: Bearer $TOKEN"

# 4. Регистрация пациента
curl -s -X POST $BASE/api/v1/patients \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"first_name":"Ivan","last_name":"Ivanov","birth_date":"1980-05-15","policy_number":"1234567890"}'

# 5. Поиск пациента по имени
curl -s "$BASE/api/v1/patients?name=Ivan" \
  -H "Authorization: Bearer $TOKEN"

# 6. Получение пациента по ID (предполагается ID=1)
curl -s "$BASE/api/v1/patients/1" \
  -H "Authorization: Bearer $TOKEN"
# Заголовок X-Cache: MISS при первом запросе, HIT при повторном

# 7. Создание медицинской записи через /records
curl -s -X POST $BASE/api/v1/records \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"patient_id":1,"date":"2026-05-20","diagnosis":"J06.9","treatment":"Rest"}'

# 8. Запись к пациенту через /patients/{id}/records
curl -s -X POST $BASE/api/v1/patients/1/records \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"date":"2026-05-21","diagnosis":"Z00.0","treatment":"Checkup"}'

# 9. История записей пациента (кэш Redis)
curl -sv "$BASE/api/v1/patients/1/records" \
  -H "Authorization: Bearer $TOKEN" 2>&1 | grep -E "X-Cache|^\["

# 10. Получение записи по ID
curl -s "$BASE/api/v1/records/1" \
  -H "Authorization: Bearer $TOKEN"

# 11. Список записей по patient_id
curl -s "$BASE/api/v1/records?patient_id=1" \
  -H "Authorization: Bearer $TOKEN"

# 12. Выход
curl -s -X POST $BASE/api/v1/auth/logout \
  -H "Authorization: Bearer $TOKEN"
```

---

## Event-Driven архитектура

### Запуск producer и consumer

#### Установка зависимостей

```bash
cd event_driven
pip install -r requirements.txt
```

#### Шаг 1 — Запустить потребителей (в отдельном терминале)

Убедитесь, что RabbitMQ уже запущен (`docker compose up -d rabbitmq`).

```bash
python consumer.py
```

Вы увидите:
```
[AuditConsumer] Ожидание событий на epic.audit (binding: #)...
[NotificationConsumer] Ожидание событий на epic.notifications (bindings: ['patient.*', 'medical_record.*'])...
[Consumer] Оба потребителя запущены. Нажмите Ctrl+C для остановки.
```

#### Шаг 2 — Опубликовать тестовые события (во втором терминале)

```bash
python producer.py
```

Вы увидите:
```
[PUBLISHED] user.registered: {"event_type": "user.registered", ...}
[PUBLISHED] patient.registered: {"event_type": "patient.registered", ...}
[PUBLISHED] medical_record.created: {"event_type": "medical_record.created", ...}
[PUBLISHED] patient.record_added: {"event_type": "patient.record_added", ...}

[DONE] Все события опубликованы.
```

#### Ожидаемый вывод consumer после получения событий

```
[AUDIT] event_type=user.registered | correlation_id=... | timestamp=...
[AUDIT] event_type=patient.registered | correlation_id=... | timestamp=...
[NOTIFICATION] Новый пациент #42 — Иванов Иван. Уведомление администратору отправлено.
[AUDIT] event_type=medical_record.created | correlation_id=... | timestamp=...
[NOTIFICATION] Запись #101 создана для пациента #42. Диагноз: J06.9 — ...
[CACHE_INVALIDATE] Удаляем ключи Redis: ['record:101', 'patient:42:records']
[AUDIT] event_type=patient.record_added | correlation_id=... | timestamp=...
[NOTIFICATION] Пациенту #42 добавлена запись #101.
[CACHE_INVALIDATE] Удаляем ключ Redis: patient:42:records
```

### RabbitMQ Management UI

После запуска откройте http://localhost:15672 (логин: `epic_user`, пароль: `epic_pass`).

В разделе **Exchanges** будет виден `epic.events` (topic).  
В разделе **Queues** — `epic.audit`, `epic.notifications`, `epic.cache`.

---

## Документация

| Файл                     | Содержание                                      |
|--------------------------|-------------------------------------------------|
| `event_driven_design.md` | Описание Event-Driven архитектуры и CQRS        |
| `event_catalog.md`       | Каталог всех событий с payload и гарантиями     |
| `event_driven/producer.py` | Producer — публикует события в RabbitMQ       |
| `event_driven/consumer.py` | Consumer — AuditService + NotificationService |
| `openapi.yaml`           | OpenAPI 3.0 спецификация REST API               |
| `docker-compose.yml`     | Полная конфигурация Docker-окружения            |

---

## Структура проекта

```
EPIC_System/
├── src/
│   ├── UserService/        # регистрация, авторизация, поиск пользователей
│   ├── PatientService/     # управление пациентами
│   ├── RecordsService/     # медицинские записи
│   ├── Storage.hpp/.cpp    # сессионное хранилище (in-memory)
│   ├── DTO.hpp             # структуры данных
│   ├── AuthHelper.hpp      # проверка токена
│   └── main.cpp            # точка входа, регистрация компонентов
├── event_driven/
│   ├── producer.py         # тестовый producer
│   ├── consumer.py         # AuditConsumer + NotificationConsumer
│   └── requirements.txt
├── event_driven_design.md
├── event_catalog.md
├── docker-compose.yml
├── openapi.yaml
└── CMakeLists.txt
```
