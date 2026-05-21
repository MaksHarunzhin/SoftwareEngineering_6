CREATE TABLE IF NOT EXISTS users (
    id         SERIAL PRIMARY KEY,
    login      VARCHAR(64)  NOT NULL UNIQUE,
    password   VARCHAR(256) NOT NULL,
    first_name VARCHAR(64)  NOT NULL,
    last_name  VARCHAR(64)  NOT NULL,
    role       VARCHAR(32)  NOT NULL CHECK (role IN ('doctor', 'nurse', 'admin')),
    created_at TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS patients (
    id             SERIAL PRIMARY KEY,
    first_name     VARCHAR(64)  NOT NULL,
    last_name      VARCHAR(64)  NOT NULL,
    middle_name    VARCHAR(64)  NOT NULL DEFAULT '',
    birth_date     DATE,
    policy_number  VARCHAR(16)  UNIQUE,
    phone          VARCHAR(20)  NOT NULL DEFAULT '',
    created_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS records (
    id         SERIAL PRIMARY KEY,
    patient_id INT  NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
    doctor_id  INT  NOT NULL REFERENCES users(id),
    date       DATE NOT NULL DEFAULT CURRENT_DATE,
    diagnosis  TEXT NOT NULL,
    treatment  TEXT NOT NULL DEFAULT '',
    notes      TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_records_patient_id  ON records(patient_id);
CREATE INDEX IF NOT EXISTS idx_records_doctor_id   ON records(doctor_id);
CREATE INDEX IF NOT EXISTS idx_records_date        ON records(date);
CREATE INDEX IF NOT EXISTS idx_users_lower_first   ON users(lower(first_name));
CREATE INDEX IF NOT EXISTS idx_users_lower_last    ON users(lower(last_name));
CREATE INDEX IF NOT EXISTS idx_patients_lower_last ON patients(lower(last_name));
CREATE INDEX IF NOT EXISTS idx_patients_lower_fn   ON patients(lower(first_name));