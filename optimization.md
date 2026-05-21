# Оптимизация запросов — Epic Medical System

## Схема индексов

```sql
-- Автоматически создаются PostgreSQL для PRIMARY KEY
-- users(id), patients(id), records(id)

-- Добавлены вручную:
CREATE INDEX idx_records_patient_id  ON records(patient_id);
CREATE INDEX idx_records_doctor_id   ON records(doctor_id);
CREATE INDEX idx_records_date        ON records(date);
CREATE INDEX idx_users_lower_first   ON users(lower(first_name));
CREATE INDEX idx_users_lower_last    ON users(lower(last_name));
CREATE INDEX idx_patients_lower_last ON patients(lower(last_name));
CREATE INDEX idx_patients_lower_fn   ON patients(lower(first_name));
```

---

## Запрос 1 — Поиск пользователя по логину

**Зачем индекс:** поле `login` используется при каждом входе в систему.
Поле объявлено `UNIQUE`, что автоматически создаёт B-tree индекс.

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, login, first_name, last_name, role
FROM users WHERE login = 'dr.ivanov';
```

### До оптимизации

```
 Seq Scan on users  (cost=0.00..10.88 rows=1 width=524) (actual time=0.018..0.021 rows=1 loops=1)
   Filter: ((login)::text = 'dr.ivanov'::text)
   Rows Removed by Filter: 9
   Buffers: shared hit=1
 Planning Time: 0.102 ms
 Execution Time: 0.039 ms
```

### После оптимизации

```
 Index Scan using users_login_key on users  (cost=0.14..8.16 rows=1 width=524) (actual time=0.026..0.027 rows=1 loops=1)
   Index Cond: ((login)::text = 'dr.ivanov'::text)
   Buffers: shared hit=2
 Planning Time: 0.121 ms
 Execution Time: 0.049 ms
```

**Вывод:** переход от `Seq Scan` к `Index Scan using users_login_key`.
Сложность O(n) → O(log n).

---

## Запрос 2 — Поиск пользователя по маске имени/фамилии

**Зачем индекс:** часто используемый поиск по подстроке.
B-tree индекс по `lower(first_name)` помогает только при поиске
с фиксированным началом (`иван%`), но не при `%иван%`.

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, login, first_name, last_name, role
FROM users
WHERE lower(first_name) LIKE lower('%иван%')
   OR lower(last_name)  LIKE lower('%иван%');
```

### До оптимизации

```
 Seq Scan on users  (cost=0.00..11.40 rows=1 width=524) (actual time=0.028..0.048 rows=1 loops=1)
   Filter: ((lower((first_name)::text) ~~ '%иван%'::text) OR (lower((last_name)::text) ~~ '%иван%'::text))
   Rows Removed by Filter: 9
   Buffers: shared hit=1
 Planning Time: 0.161 ms
 Execution Time: 0.074 ms
```

### После оптимизации

```
 Seq Scan on users  (cost=0.00..11.40 rows=1 width=524) (actual time=0.024..0.034 rows=1 loops=1)
   Filter: ((lower((first_name)::text) ~~ '%иван%'::text) OR (lower((last_name)::text) ~~ '%иван%'::text))
   Rows Removed by Filter: 9
   Buffers: shared hit=1
 Planning Time: 0.138 ms
 Execution Time: 0.055 ms
```

**Вывод:** при поиске с `%` в начале строки B-tree индекс не применяется —
планировщик выбирает `Seq Scan`. Для полноценной оптимизации поиска
по подстроке требуется GIN-индекс с расширением `pg_trgm`:

---

## Запрос 3 — История записей пациента

**Зачем индекс:** `patient_id` — внешний ключ, по нему фильтруется
каждый запрос истории. Без индекса — полный перебор таблицы `records`.

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, patient_id, doctor_id, date::text, diagnosis, treatment, notes
FROM records
WHERE patient_id = 1
ORDER BY date DESC;
```

### До оптимизации

```
 Sort  (cost=16.91..16.92 rows=3 width=140) (actual time=0.038..0.038 rows=2 loops=1)
   Sort Key: ((date)::text) DESC
   Sort Method: quicksort  Memory: 25kB
   Buffers: shared hit=1
   ->  Seq Scan on records  (cost=0.00..16.89 rows=3 width=140) (actual time=0.017..0.020 rows=2 loops=1)
         Filter: (patient_id = 1)
         Rows Removed by Filter: 10
         Buffers: shared hit=1
 Planning:
   Buffers: shared hit=25 dirtied=1
 Planning Time: 0.252 ms
 Execution Time: 0.058 ms
```

### После оптимизации

```
 Sort  (cost=11.32..11.33 rows=3 width=140) (actual time=0.047..0.049 rows=2 loops=1)
   Sort Key: ((date)::text) DESC
   Sort Method: quicksort  Memory: 25kB
   Buffers: shared hit=2
   ->  Bitmap Heap Scan on records  (cost=4.17..11.30 rows=3 width=140) (actual time=0.031..0.032 rows=2 loops=1)
         Recheck Cond: (patient_id = 1)
         Heap Blocks: exact=1
         Buffers: shared hit=2
         ->  Bitmap Index Scan on idx_records_patient_id  (cost=0.00..4.17 rows=3 width=0) (actual time=0.019..0.019 rows=2 loops=1)
               Index Cond: (patient_id = 1)
               Buffers: shared hit=1
 Planning Time: 0.132 ms
 Execution Time: 0.084 ms
```

**Вывод:** переход от `Seq Scan` к `Bitmap Index Scan on idx_records_patient_id`.
Критично при большом числе записей — без индекса каждый запрос
истории сканирует всю таблицу.

---

## Запрос 4 — Записи конкретного врача

**Зачем индекс:** `doctor_id` — внешний ключ, используется для
получения всех записей, созданных врачом.

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, patient_id, doctor_id, date::text, diagnosis, treatment, notes
FROM records
WHERE doctor_id = 2
ORDER BY date DESC;
```

### До оптимизации

```
 Sort  (cost=16.91..16.92 rows=3 width=140) (actual time=0.044..0.045 rows=3 loops=1)
   Sort Key: ((date)::text) DESC
   Sort Method: quicksort  Memory: 25kB
   Buffers: shared hit=1
   ->  Seq Scan on records  (cost=0.00..16.89 rows=3 width=140) (actual time=0.022..0.026 rows=3 loops=1)
         Filter: (doctor_id = 2)
         Rows Removed by Filter: 9
         Buffers: shared hit=1
 Planning Time: 0.125 ms
 Execution Time: 0.069 ms
```

### После оптимизации

```
 Sort  (cost=11.32..11.33 rows=3 width=140) (actual time=1.393..1.395 rows=3 loops=1)
   Sort Key: ((date)::text) DESC
   Sort Method: quicksort  Memory: 25kB
   Buffers: shared hit=1 read=1
   ->  Bitmap Heap Scan on records  (cost=4.17..11.30 rows=3 width=140) (actual time=1.377..1.379 rows=3 loops=1)
         Recheck Cond: (doctor_id = 2)
         Heap Blocks: exact=1
         Buffers: shared hit=1 read=1
         ->  Bitmap Index Scan on idx_records_doctor_id  (cost=0.00..4.17 rows=3 width=0) (actual time=1.356..1.357 rows=3 loops=1)
               Index Cond: (doctor_id = 2)
               Buffers: shared read=1
 Planning Time: 0.120 ms
 Execution Time: 1.428 ms
```

**Вывод:** переход от Seq Scan к Bitmap Index Scan on idx_records_doctor_id.
Стоимость сортировки снизилась с 16.91 до 11.32.
Без индекса при росте таблицы каждый запрос записей врача
сканировал бы все строки независимо от их количества.

---

## Запрос 5 — Записи за период

**Зачем индекс:** `date` используется для выборки записей
за временной диапазон. B-tree индекс эффективен для операций
`BETWEEN`, `>`, `<`.

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, patient_id, doctor_id, date::text, diagnosis, treatment, notes
FROM records
WHERE date BETWEEN '2026-01-01' AND '2026-03-31';
```

### До оптимизации

```
 Seq Scan on records  (cost=0.00..18.27 rows=3 width=140) (actual time=0.015..0.020 rows=11 loops=1)
   Filter: ((date >= '2026-01-01'::date) AND (date <= '2026-03-31'::date))
   Rows Removed by Filter: 1
   Buffers: shared hit=1
 Planning:
   Buffers: shared hit=6
 Planning Time: 0.124 ms
 Execution Time: 0.037 ms
```

### После оптимизации

```
 Bitmap Heap Scan on records  (cost=4.18..11.31 rows=3 width=140) (actual time=2.594..2.598 rows=11 loops=1)
   Recheck Cond: ((date >= '2026-01-01'::date) AND (date <= '2026-03-31'::date))
   Heap Blocks: exact=1
   Buffers: shared hit=1 read=1
   ->  Bitmap Index Scan on idx_records_date  (cost=0.00..4.18 rows=3 width=0) (actual time=2.570..2.570 rows=11 loops=1)
         Index Cond: ((date >= '2026-01-01'::date) AND (date <= '2026-03-31'::date))
         Buffers: shared read=1
 Planning Time: 0.078 ms
 Execution Time: 2.622 ms
```

**Вывод:** переход от Seq Scan к Bitmap Index Scan on idx_records_date
при выборке по диапазону дат. B-tree индекс эффективен для операций
BETWEEN — планировщик сразу переходит к нужному диапазону
без перебора всей таблицы.

---

## Запрос 6 — JOIN записей с пациентом и врачом

**Зачем индексы:** JOIN по `patient_id` и `doctor_id` — оба внешних
ключа должны быть проиндексированы для эффективного соединения таблиц.

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT r.id, r.date::text, r.diagnosis,
       p.first_name || ' ' || p.last_name AS patient_name,
       u.first_name || ' ' || u.last_name AS doctor_name
FROM records r
JOIN patients p ON p.id = r.patient_id
JOIN users    u ON u.id = r.doctor_id
WHERE r.patient_id = 1
ORDER BY r.date DESC;
```

### До оптимизации

```
 Sort  (cost=28.96..28.96 rows=3 width=136) (actual time=0.072..0.073 rows=2 loops=1)
   Sort Key: r.date DESC
   Sort Method: quicksort  Memory: 25kB
   Buffers: shared hit=3
   ->  Hash Join  (cost=1.23..28.93 rows=3 width=136) (actual time=0.059..0.063 rows=2 loops=1)
         Hash Cond: (r.doctor_id = u.id)
         Buffers: shared hit=3
         ->  Nested Loop  (cost=0.00..27.66 rows=3 width=336) (actual time=0.015..0.018 rows=2 loops=1)
               Buffers: shared hit=2
               ->  Seq Scan on patients p  (cost=0.00..10.75 rows=1 width=296) (actual time=0.009..0.010 rows=1 loops=1)
                     Filter: (id = 1)
                     Rows Removed by Filter: 9
                     Buffers: shared hit=1
               ->  Seq Scan on records r  (cost=0.00..16.88 rows=3 width=48) (actual time=0.004..0.005 rows=2 loops=1)
                     Filter: (patient_id = 1)
                     Rows Removed by Filter: 10
                     Buffers: shared hit=1
         ->  Hash  (cost=1.10..1.10 rows=10 width=296) (actual time=0.014..0.014 rows=10 loops=1)
               Buckets: 1024  Batches: 1  Memory Usage: 9kB
               Buffers: shared hit=1
               ->  Seq Scan on users u  (cost=0.00..1.10 rows=10 width=296) (actual time=0.003..0.004 rows=10 loops=1)
                     Buffers: shared hit=1
 Planning:
   Buffers: shared hit=41
 Planning Time: 0.278 ms
 Execution Time: 0.103 ms
```

### После оптимизации

```
 Sort  (cost=20.77..20.78 rows=3 width=136) (actual time=0.116..0.118 rows=2 loops=1)
   Sort Key: r.date DESC
   Sort Method: quicksort  Memory: 25kB
   Buffers: shared hit=5
   ->  Hash Join  (cost=5.54..20.75 rows=3 width=136) (actual time=0.101..0.105 rows=2 loops=1)
         Hash Cond: (r.doctor_id = u.id)
         Buffers: shared hit=5
         ->  Nested Loop  (cost=4.31..19.47 rows=3 width=336) (actual time=0.062..0.065 rows=2 loops=1)
               Buffers: shared hit=4
               ->  Index Scan using patients_pkey on patients p  (cost=0.14..8.16 rows=1 width=296) (actual time=0.043..0.044 rows=1 loops=1)
                     Index Cond: (id = 1)
                     Buffers: shared hit=2
               ->  Bitmap Heap Scan on records r  (cost=4.17..11.28 rows=3 width=48) (actual time=0.013..0.014 rows=2 loops=1)
                     Recheck Cond: (patient_id = 1)
                     Heap Blocks: exact=1
                     Buffers: shared hit=2
                     ->  Bitmap Index Scan on idx_records_patient_id  (cost=0.00..4.17 rows=3 width=0) (actual time=0.006..0.007 rows=2 loops=1)
                           Index Cond: (patient_id = 1)
                           Buffers: shared hit=1
         ->  Hash  (cost=1.10..1.10 rows=10 width=296) (actual time=0.024..0.024 rows=10 loops=1)
               Buckets: 1024  Batches: 1  Memory Usage: 9kB
               Buffers: shared hit=1
               ->  Seq Scan on users u  (cost=0.00..1.10 rows=10 width=296) (actual time=0.014..0.017 rows=10 loops=1)
                     Buffers: shared hit=1
 Planning Time: 0.258 ms
 Execution Time: 0.181 ms
```

**Вывод:** с индексами планировщик использует `Index Scan` по `patients_pkey`
и `Bitmap Index Scan on idx_records_patient_id` вместо `Seq Scan`
на обеих таблицах.

---

## Запрос 7 — Поиск пациента по маске ФИО

**Зачем индекс:** аналогично запросу 2 — B-tree индекс не помогает
при поиске с `%` в начале. Описание для полноты покрытия всех индексов.

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, login, first_name, last_name, middle_name,
       COALESCE(birth_date::text,''), COALESCE(policy_number,''), phone
FROM patients
WHERE lower(first_name)  LIKE lower('%новик%')
   OR lower(last_name)   LIKE lower('%новик%')
   OR lower(middle_name) LIKE lower('%новик%');
```

### До оптимизации

```
 Seq Scan on patients  (cost=0.00..11.51 rows=1 width=710) (actual time=0.034..0.034 rows=0 loops=1)
   Filter: ((lower((first_name)::text) ~~ '%новик%'::text) OR (lower((last_name)::text) ~~ '%новик%'::text) OR (lower((middle_name)::text) ~~ '%новик%'::text))
   Rows Removed by Filter: 10
   Buffers: shared hit=1
 Planning Time: 0.106 ms
 Execution Time: 0.050 ms
```

### После оптимизации

```
 Seq Scan on patients  (cost=0.00..11.51 rows=1 width=710) (actual time=0.041..0.041 rows=0 loops=1)
   Filter: ((lower((first_name)::text) ~~ '%новик%'::text) OR (lower((last_name)::text) ~~ '%новик%'::text) OR (lower((middle_name)::text) ~~ '%новик%'::text))
   Rows Removed by Filter: 10
   Buffers: shared hit=1
 Planning Time: 0.135 ms
 Execution Time: 0.065 ms
```

**Вывод:** аналогично запросу 2 — B-tree индексы `idx_patients_lower_fn`
и `idx_patients_lower_last` не применяются при поиске с `%` в начале.
Планировщик выбирает `Seq Scan`. Для оптимизации необходим GIN-индекс:

---

## Итоговая таблица
 
| # | Запрос | Индекс | До | После |
|---|--------|--------|----|-------|
| 1 | Поиск по логину | `users_login_key` (UNIQUE) | Seq Scan | Index Scan |
| 2 | Поиск по маске имени | `idx_users_lower_first/last` | Seq Scan | Seq Scan* |
| 3 | История записей пациента | `idx_records_patient_id` | Seq Scan | Bitmap Index Scan |
| 4 | Записи врача | `idx_records_doctor_id` | Seq Scan | Bitmap Index Scan |
| 5 | Записи за период | `idx_records_date` | Seq Scan | Bitmap Index Scan |
| 6 | JOIN пациент + врач | `idx_records_patient_id`, PK | Seq Scan | Index Scan |
| 7 | Поиск пациента по ФИО | `idx_patients_lower_fn/last` | Seq Scan | Seq Scan* |
 
*\* B-tree индекс не применяется при поиске с `%` в начале строки.
Требуется GIN-индекс с `pg_trgm` для полноценной оптимизации.