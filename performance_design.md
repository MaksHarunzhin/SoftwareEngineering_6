# Performance Design — EPIC Medical System (Вариант 20)

## 1. Анализ производительности

### Hot paths (часто вызываемые операции)

| Endpoint | Метод | Причина нагрузки |
|---|---|---|
| `GET /v1/users?login=` | GET | Аутентификация: каждый запрос в системе проходит через `RequireAuth`, который ищет сессию. Логин-поиск — реакция на каждый POST /auth/login |
| `GET /v1/patients?name=` | GET | Поиск пациентов — основная операция при приёме: врач ищет карту до осмотра |
| `GET /v1/patients/{id}/records` | GET | История болезни: самый частый запрос на чтение в течение сессии врача |
| `GET /v1/records/{id}` | GET | Просмотр конкретной записи — повторные обращения к одной карте |

### Slow paths (потенциально медленные операции)

| Операция | Причина |
|---|---|
| `WHERE lower(first_name) LIKE '%mask%'` | B-tree индекс не работает при `%` в начале маски — Seq Scan по всей таблице пациентов |
| `SELECT ... FROM records WHERE patient_id = $1 ORDER BY date DESC` | При большом числе записей — растёт с ростом данных, хотя индекс есть |
| `ValidateSession(token)` в `RequireAuth` | In-memory mutex lock на каждый запрос — потенциальный bottleneck при высокой нагрузке |

### Требования к производительности

- **Время отклика:** < 200 мс для операций чтения, < 500 мс для записи
- **Пропускная способность:** до 100 RPS на чтение, до 20 RPS на запись (медицинская система, не публичный сервис)
- **Доступность:** 99.9% (допустимо ~8 часов простоя в год)

---

## 2. Стратегия кеширования

### Какие данные кешировать

| Данные | Обоснование |
|---|---|
| Карточка пациента `GET /v1/patients/{id}` | Редко изменяется (ФИО, дата рождения, полис). Читается при каждом осмотре |
| Конкретная медицинская запись `GET /v1/records/{id}` | Иммутабельна после создания — идеальный кандидат |
| Список записей пациента `GET /v1/patients/{id}/records` | Читается часто, добавляются новые записи — кешируется с коротким TTL |
| Результат поиска пользователя по логину `GET /v1/users?login=` | Данные пользователя стабильны, логин уникален |

**Не кешируем:**
- Результаты поиска по маске имени (`?name=`) — слишком много вариантов ключей, высокая вероятность промаха кеша
- POST/PUT/DELETE операции — только read-through

### Выбор стратегии для каждого типа

| Данные | Стратегия | Обоснование |
|---|---|---|
| `GET /v1/patients/{id}` | **Cache-Aside (Lazy Loading)** | Читаем из кеша, при промахе — из БД, пишем в кеш. Простая реализация, подходит для редко изменяемых данных |
| `GET /v1/records/{id}` | **Cache-Aside** | Запись иммутабельна, промахи редки после первого чтения |
| `GET /v1/patients/{id}/records` | **Cache-Aside** с коротким TTL | Список может пополняться — короткий TTL гарантирует актуальность |
| `GET /v1/users?login=` | **Cache-Aside** | Данные пользователя стабильны между запросами |

**Почему не Write-Through / Write-Back:**
- Write-Through требует синхронного обновления кеша при каждой записи — добавляет latency на POST запросы
- Write-Back (асинхронная запись) неприемлема для медицинской системы — риск потери данных
- Cache-Aside даёт наилучший баланс между простотой и корректностью

### TTL (Time To Live)

| Ключ кеша | TTL | Обоснование |
|---|---|---|
| `patient:{id}` | 300 сек (5 мин) | Данные пациента меняются крайне редко |
| `record:{id}` | 3600 сек (1 час) | Записи иммутабельны, можно кешировать надолго |
| `patient:{id}:records` | 60 сек (1 мин) | Список может пополняться, нужна актуальность |
| `user:login:{login}` | 120 сек (2 мин) | Данные пользователя стабильны |

### Стратегия инвалидации кеша

| Событие | Ключи для инвалидации |
|---|---|
| `POST /v1/patients/{id}/records` — добавление записи пациенту | `patient:{id}:records` |
| `POST /v1/records` — создание записи | `patient:{patient_id}:records` |
| Обновление данных пациента (если добавить PATCH) | `patient:{id}` |

**Метод:** явная инвалидация (`DEL`) после успешной записи в БД.  
**Обоснование:** TTL служит страховкой от забытой инвалидации, явный DEL — основным механизмом.

---

## 3. Реализация кеширования

Кеширование реализовано через Redis с использованием **userver Redis component**.

### Подключение Redis к userver

В `main.cpp` добавляется компонент Redis:

```cpp
#include <userver/storages/redis/component.hpp>
#include <userver/storages/redis/client.hpp>

// В component_list:
.Append<userver::storages::redis::SubscribeClient>()
.Append<userver::components::Redis>("redis-db")
```

### Endpoint 1: `GET /v1/patients/{id}` — кеш карточки пациента

**Логика Cache-Aside:**

```cpp
string PatientByIdHandler::HandleRequestThrow(
    const userver::server::http::HttpRequest& req,
    userver::server::request::RequestContext&) const {
  RequireAuth(req);

  int patientId = ParseInt(req.GetPathArg("id"));
  if (patientId < 0) {
    req.SetResponseStatus(userver::server::http::HttpStatus::kBadRequest);
    return R"({"error":"Invalid id"})";
  }

  // 1. Проверяем кеш
  const string cacheKey = "patient:" + std::to_string(patientId);
  auto cached = redis_client_->Get(cacheKey).Get();
  if (cached) {
    return *cached;  // Cache HIT — возвращаем сразу
  }

  // 2. Cache MISS — идём в БД
  auto res = postgre_db->Execute(
      userver::storages::postgres::ClusterHostType::kSlave,  // читаем с реплики
      "SELECT id, first_name, last_name, middle_name, "
      "birth_date, policy_number, phone FROM patients WHERE id = $1",
      patientId);

  if (res.IsEmpty()) {
    req.SetResponseStatus(userver::server::http::HttpStatus::kNotFound);
    return R"({"error":"Patient not found"})";
  }

  string json = userver::formats::json::ToString(PatientToJson(RowToPatient(res[0])));

  // 3. Пишем в кеш с TTL 300 секунд
  redis_client_->Set(cacheKey, json, std::chrono::seconds(300));

  return json;
}
```

### Endpoint 2: `GET /v1/patients/{id}/records` — кеш истории записей

```cpp
// GET — история записей пациента
const string listKey = "patient:" + std::to_string(patientId) + ":records";
auto cachedList = redis_client_->Get(listKey).Get();
if (cachedList) {
  return *cachedList;  // Cache HIT
}

auto res = postgre_db->Execute(
    userver::storages::postgres::ClusterHostType::kSlave,
    kSelectRecord + " WHERE patient_id = $1 ORDER BY date DESC",
    patientId);

// ... формирование JSON ...
string json = userver::formats::json::ToString(arr.ExtractValue());

// TTL 60 секунд — список пополняется
redis_client_->Set(listKey, json, std::chrono::seconds(60));
return json;
```

### Инвалидация кеша при POST

```cpp
// POST — добавление записи: инвалидируем кеш списка
if (req.GetMethod() == userver::server::http::HttpMethod::kPost) {
  // ... INSERT в БД ...

  // Инвалидация: список записей пациента устарел
  redis_client_->Del({"patient:" + std::to_string(patientId) + ":records"});

  req.SetResponseStatus(userver::server::http::HttpStatus::kCreated);
  return userver::formats::json::ToString(RecordToJson(RowToRecord(res[0])));
}
```

### Конфигурация Redis в docker-compose.yaml

```yaml
redis:
  image: redis:7-alpine
  command: redis-server --maxmemory 256mb --maxmemory-policy allkeys-lru
  ports:
    - "6379:6379"
  healthcheck:
    test: ["CMD", "redis-cli", "ping"]
    interval: 2s
    timeout: 5s
    retries: 10
```

---

## 4. Проектирование Rate Limiting

### Какие endpoints требуют ограничения

| Endpoint | Причина | Алгоритм | Лимит |
|---|---|---|---|
| `POST /auth/register` | Защита от массовой регистрации ботов, DDoS | **Fixed Window Counter** | 10 req/мин с IP |
| `POST /auth/login` | Защита от brute-force атак на пароли | **Sliding Window Counter** | 5 req/мин с IP |
| `GET /v1/patients?name=` | Поиск по маске — Seq Scan, дорогая операция | **Token Bucket** | 30 req/мин с токена |
| `GET /v1/patients/{id}/records` | Bulk-чтение истории — нагрузка на БД | **Token Bucket** | 60 req/мин с токена |

### Выбор алгоритма

**`POST /auth/login` → Sliding Window Counter:**
- Точнее Fixed Window: нет эффекта «двойного удара» на границе окна
- Критично для brute-force: атака в 23:59 + 00:01 не должна давать 10 попыток за 2 секунды
- Хранится в Redis: `ZSET login_rl:{ip}` с timestamp-ами запросов

**`POST /auth/register` → Fixed Window Counter:**
- Регистрация — редкая операция, точность менее критична
- Дешевле в реализации: `INCR + EXPIRE` в Redis
- Атака двойного окна некритична — регистрация не секрет

**`GET /v1/patients?name=` → Token Bucket:**
- Допускает burst (врач быстро ищет несколько пациентов подряд)
- Сглаживает нагрузку на Seq Scan в долгосрочной перспективе
- Хранится в Redis: `{tokens, last_refill_time}`

### Лимиты

| Endpoint | Обычный пользователь | Роль admin |
|---|---|---|
| `POST /auth/login` | 5 req/мин с IP | 5 req/мин с IP (одинаково) |
| `POST /auth/register` | 10 req/мин с IP | без лимита |
| `GET /v1/patients?name=` | 30 req/мин | 100 req/мин |
| `GET /v1/patients/{id}/records` | 60 req/мин | без лимита |

---

## 5. Реализация Rate Limiting

### `POST /auth/login` — Sliding Window Counter (Redis ZSET)

```cpp
bool CheckLoginRateLimit(
    userver::storages::redis::ClientPtr& redis,
    const std::string& ip,
    const userver::server::http::HttpRequest& req) {

  const string key = "rl:login:" + ip;
  const int limit = 5;
  const int windowSec = 60;

  auto now = std::chrono::system_clock::now().time_since_epoch();
  auto nowMs = std::chrono::duration_cast<std::chrono::milliseconds>(now).count();
  auto windowStart = nowMs - windowSec * 1000;

  // Транзакция: удалить устаревшие, посчитать, добавить текущий
  auto pipeline = redis->Multi();
  pipeline.Zremrangebyscore(key, "-inf", std::to_string(windowStart));
  pipeline.Zcard(key);
  pipeline.Zadd(key, {std::to_string(nowMs), std::to_string(nowMs)});
  pipeline.Expire(key, std::chrono::seconds(windowSec));
  auto results = pipeline.Exec().Get();

  long long count = results[1].As<long long>();

  // Заголовки
  req.SetResponseHeader("X-RateLimit-Limit", std::to_string(limit));
  req.SetResponseHeader("X-RateLimit-Remaining", std::to_string(std::max(0LL, limit - count - 1)));
  req.SetResponseHeader("X-RateLimit-Reset", std::to_string((nowMs + windowSec * 1000) / 1000));

  return count < limit;
}

// В LoginHandler::HandleRequestThrow:
string LoginHandler::HandleRequestThrow(
    const userver::server::http::HttpRequest& req,
    userver::server::request::RequestContext&) const {

  const string ip = req.GetHeader("X-Real-IP").empty()
                  ? "unknown"
                  : req.GetHeader("X-Real-IP");

  if (!CheckLoginRateLimit(redis_client_, ip, req)) {
    req.SetResponseStatus(userver::server::http::HttpStatus::kTooManyRequests);
    return R"({"error":"Too many login attempts. Try again later."})";
  }

  // ... остальная логика ...
}
```

### HTTP-заголовки Rate Limit (стандарт RFC 6585 + де-факто)

Все ограничиваемые endpoints возвращают:

```
X-RateLimit-Limit: 5          # максимум запросов в окне
X-RateLimit-Remaining: 3      # осталось запросов
X-RateLimit-Reset: 1746561600 # Unix timestamp сброса окна
```

При превышении:
```
HTTP/1.1 429 Too Many Requests
X-RateLimit-Limit: 5
X-RateLimit-Remaining: 0
X-RateLimit-Reset: 1746561660
Retry-After: 47

{"error": "Too many login attempts. Try again later."}
```

---

## 6. Анализ влияния на производительность

### Влияние кеширования

**Ключевая метрика — Cache Hit Rate (CHR):**

```
CHR = Cache Hits / (Cache Hits + Cache Misses) × 100%
```

Целевые значения:
- `patient:{id}` → ожидаемый CHR **> 85%** (карточка читается многократно за сессию)
- `record:{id}` → ожидаемый CHR **> 90%** (иммутабельна, долгий TTL)
- `patient:{id}:records` → ожидаемый CHR **> 60%** (короткий TTL снижает hit rate)

**Снижение нагрузки на PostgreSQL:**

| Сценарий | Без кеша | С кешем |
|---|---|---|
| 100 врачей смотрят карты 10 пациентов | 1000 SELECT к БД | ~150 SELECT (первый промах + редкие инвалидации) |
| Повторное чтение записи за сессию | N × SELECT | 1 SELECT + N-1 из Redis |

**Влияние на latency:**
- Redis GET: ~0.5–2 мс (локальная сеть)
- PostgreSQL SELECT с индексом: ~5–50 мс
- **Ускорение при cache hit: в 10–25 раз**

### Влияние Rate Limiting

- Защищает от brute-force: 5 попыток/мин исключают перебор паролей
- Защищает Seq Scan (`?name=`): ограничение 30 req/мин предотвращает перегрузку БД поисковыми запросами
- Предсказуемость нагрузки: Token Bucket сглаживает всплески

### Метрики для мониторинга

| Метрика | Инструмент | Порог тревоги |
|---|---|---|
| Cache Hit Rate | Redis `INFO stats` → `keyspace_hits / (keyspace_hits + keyspace_misses)` | < 70% |
| Redis memory usage | `redis-cli INFO memory` | > 80% maxmemory |
| Количество 429 ответов | Application logs / Prometheus counter | > 50/мин |
| Время ответа p95 | userver built-in metrics | > 500 мс |
| PostgreSQL active connections | `pg_stat_activity` | > 80% pool size |
| Evicted keys (Redis) | `INFO stats` → `evicted_keys` | > 0 (сигнал нехватки памяти) |

### Измерение эффективности кеширования

```bash
# Hit rate в реальном времени
redis-cli INFO stats | grep -E "keyspace_hits|keyspace_misses"

# Keyspace — количество ключей по паттернам
redis-cli --scan --pattern "patient:*" | wc -l
redis-cli --scan --pattern "record:*" | wc -l

# TTL оставшееся для конкретного ключа
redis-cli TTL "patient:42"
```

**Нагрузочное тестирование (Apache Bench):**
```bash
# До кеширования
ab -n 1000 -c 10 -H "Authorization: Bearer <token>" http://localhost:8080/v1/patients/1

# После кеширования — сравниваем Requests/sec и Time per request
```
