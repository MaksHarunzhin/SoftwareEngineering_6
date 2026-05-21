-- 1. ПОЛЬЗОВАТЕЛИ (сотрудники)

-- Создание нового пользователя (сотрудника)
INSERT INTO users (login, password, first_name, last_name, role)
VALUES ('dr.smirnov', 'pass123', 'Олег', 'Смирнов', 'doctor')
RETURNING id, login, first_name, last_name, role;

-- Поиск пользователя по логину
SELECT id, login, first_name, last_name, role
FROM users
WHERE login = 'dr.smirnov';

-- Поиск пользователя по маске имени и фамилии
SELECT id, login, first_name, last_name, role
FROM users
WHERE lower(first_name) LIKE lower('%иван%')
   OR lower(last_name)  LIKE lower('%иван%');

-- 2. ПАЦИЕНТЫ

-- Регистрация пациента
INSERT INTO patients (login, password, first_name, last_name, middle_name,
                      birth_date, policy_number, phone)
VALUES ('novikov.k', 'pass123', 'Кирилл', 'Новиков', 'Андреевич',
        '1995-08-20', '1111222233334444', '+79011234567')
RETURNING id, login, first_name, last_name, middle_name,
          birth_date::text, policy_number, phone;

-- Поиск пациента по ФИО (маска по имени, фамилии или отчеству)
SELECT id, login, first_name, last_name, middle_name,
       COALESCE(birth_date::text, '') AS birth_date,
       COALESCE(policy_number, '')    AS policy_number,
       phone
FROM patients
WHERE lower(first_name)  LIKE lower('%новик%')
   OR lower(last_name)   LIKE lower('%новик%')
   OR lower(middle_name) LIKE lower('%новик%');

-- Получение пациента по ID
SELECT id, login, first_name, last_name, middle_name,
       COALESCE(birth_date::text, '') AS birth_date,
       COALESCE(policy_number, '')    AS policy_number,
       phone
FROM patients
WHERE id = 1;

-- Обновление данных пациента
UPDATE patients
SET first_name    = CASE WHEN 'Алексей' = '' THEN first_name    ELSE 'Алексей' END,
    last_name     = CASE WHEN 'Фёдоров' = '' THEN last_name     ELSE 'Фёдоров' END,
    phone         = CASE WHEN '+79001234567' = '' THEN phone     ELSE '+79001234567' END
WHERE id = 1
RETURNING id, login, first_name, last_name, middle_name,
          COALESCE(birth_date::text,''), COALESCE(policy_number,''), phone;

-- Удаление пациента
DELETE FROM patients WHERE id = 1;

-- 3. МЕДИЦИНСКИЕ ЗАПИСИ

-- Создание медицинской записи (через маршрут /patients/{id}/records)
INSERT INTO records (patient_id, doctor_id, date, diagnosis, treatment, notes)
VALUES (1, 2, CURRENT_DATE, 'ОРВИ', 'Постельный режим, обильное питьё',
        'Повторный приём через 5 дней')
RETURNING id, patient_id, doctor_id, date::text, diagnosis, treatment, notes;

-- Получение записи по коду (ID)
SELECT id, patient_id, doctor_id, date::text,
       diagnosis, treatment, notes
FROM records
WHERE id = 1;

-- Добавление записи к пациенту (то же что и создание, через patient_id из URL)
INSERT INTO records (patient_id, doctor_id, date, diagnosis, treatment, notes)
VALUES (2, 3, '2026-04-08', 'Гипертония',
        'Антигипертензивные препараты', 'Контроль АД ежедневно')
RETURNING id, patient_id, doctor_id, date::text, diagnosis, treatment, notes;

-- Получение истории записей пациента
SELECT id, patient_id, doctor_id, date::text,
       diagnosis, treatment, notes
FROM records
WHERE patient_id = 1
ORDER BY date DESC;

-- Обновление медицинской записи
UPDATE records
SET diagnosis = CASE WHEN 'Грипп' = '' THEN diagnosis ELSE 'Грипп' END,
    treatment = CASE WHEN 'Антивирусные' = '' THEN treatment ELSE 'Антивирусные' END,
    notes     = CASE WHEN 'Повторный приём' = '' THEN notes ELSE 'Повторный приём' END
WHERE id = 1
RETURNING id, patient_id, doctor_id, date::text, diagnosis, treatment, notes;

-- Удаление медицинской записи
DELETE FROM records WHERE id = 1;

-- 4. ВСПОМОГАТЕЛЬНЫЕ ЗАПРОСЫ

-- Аутентификация сотрудника
SELECT id, role FROM users
WHERE login = 'dr.ivanov' AND password = 'pass123';

-- Аутентификация пациента
SELECT id FROM patients
WHERE login = 'fedorov.a' AND password = 'pass123';

-- Проверка уникальности логина сотрудника
SELECT 1 FROM users WHERE login = 'dr.smirnov';

-- Проверка уникальности логина пациента
SELECT 1 FROM patients WHERE login = 'novikov.k';

-- Проверка существования пациента перед созданием записи
SELECT 1 FROM patients WHERE id = 1;

-- Получение автора записи (для проверки прав на удаление)
SELECT doctor_id FROM records WHERE id = 1;

-- Записи пациента с именем врача (расширенный JOIN)
SELECT r.id,
       r.date::text,
       r.diagnosis,
       r.treatment,
       r.notes,
       p.first_name || ' ' || p.last_name AS patient_name,
       u.first_name || ' ' || u.last_name AS doctor_name
FROM records r
JOIN patients p ON p.id = r.patient_id
JOIN users    u ON u.id = r.doctor_id
WHERE r.patient_id = 1
ORDER BY r.date DESC;