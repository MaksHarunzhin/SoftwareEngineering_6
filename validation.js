'use strict';

// Скрипт настройки $jsonSchema-валидации и её тестирования.
// Запуск: node validation.js
// Или с явным URL: MONGO_URL=mongodb://epic_user:epic_pass@localhost:27017/epic_db?authSource=epic_db node validation.js

const { MongoClient, ObjectId } = require('mongodb');

const MONGO_URL = process.env.MONGO_URL ||
  'mongodb://epic_user:epic_pass@localhost:27017/epic_db?authSource=epic_db';

async function setup() {
  const client = new MongoClient(MONGO_URL);

  try {
    await client.connect();
    const db = client.db('epic_db');
    console.log('Setting up $jsonSchema validation...\n');

    // ─────────────────────────────────────────────────────────────
    //  USERS
    // ─────────────────────────────────────────────────────────────
    await db.command({
      collMod: 'users',
      validator: {
        $jsonSchema: {
          bsonType: 'object',
          title: 'User',
          required: ['login', 'passwordHash', 'firstName', 'lastName', 'role'],
          properties: {
            login: {
              bsonType: 'string',
              pattern: '^[a-z][a-z0-9._-]{2,29}$',
              description: 'Логин: строчные буквы/цифры/точки/дефисы, 3–30 символов',
            },
            passwordHash: {
              bsonType: 'string',
              minLength: 10,
              description: 'Хеш пароля, minLength: 10',
            },
            firstName: { bsonType: 'string', minLength: 1, maxLength: 100 },
            lastName:  { bsonType: 'string', minLength: 1, maxLength: 100 },
            role: {
              bsonType: 'string',
              enum: ['doctor', 'nurse', 'admin'],
              description: 'Роль: doctor | nurse | admin',
            },
            createdAt: { bsonType: 'date' },
          },
        },
      },
      validationLevel: 'strict',
      validationAction: 'error',
    });
    console.log('✓ Validation set: users');

    // ─────────────────────────────────────────────────────────────
    //  PATIENTS
    // ─────────────────────────────────────────────────────────────
    await db.command({
      collMod: 'patients',
      validator: {
        $jsonSchema: {
          bsonType: 'object',
          title: 'Patient',
          required: ['firstName', 'lastName', 'birthDate', 'policyNumber', 'phone'],
          properties: {
            firstName:  { bsonType: 'string', minLength: 1, maxLength: 100 },
            lastName:   { bsonType: 'string', minLength: 1, maxLength: 100 },
            middleName: { bsonType: 'string', maxLength: 100 },
            birthDate:  { bsonType: 'date' },
            policyNumber: {
              bsonType: 'string',
              pattern: '^[0-9]{16}$',
              description: 'Номер полиса: ровно 16 цифр',
            },
            phone: {
              bsonType: 'string',
              pattern: '^\\+7[0-9]{10}$',
              description: 'Телефон в формате +7XXXXXXXXXX',
            },
            address: {
              bsonType: 'object',
              properties: {
                city:      { bsonType: 'string' },
                street:    { bsonType: 'string' },
                apartment: { bsonType: 'string' },
              },
            },
            bloodType: {
              bsonType: 'string',
              enum: ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'],
            },
            allergies:          { bsonType: 'array', items: { bsonType: 'string' } },
            chronicConditions:  { bsonType: 'array', items: { bsonType: 'string' } },
            registeredAt:       { bsonType: 'date' },
          },
        },
      },
      validationLevel: 'strict',
      validationAction: 'error',
    });
    console.log('✓ Validation set: patients');

    // ─────────────────────────────────────────────────────────────
    //  RECORDS
    // ─────────────────────────────────────────────────────────────
    await db.command({
      collMod: 'records',
      validator: {
        $jsonSchema: {
          bsonType: 'object',
          title: 'MedicalRecord',
          required: ['patientId', 'doctorId', 'date', 'diagnosis', 'treatment'],
          properties: {
            patientId:  { bsonType: 'objectId' },
            doctorId:   { bsonType: 'objectId' },
            patientSnapshot: {
              bsonType: 'object',
              required: ['firstName', 'lastName'],
              properties: {
                firstName:  { bsonType: 'string' },
                lastName:   { bsonType: 'string' },
                middleName: { bsonType: 'string' },
              },
            },
            doctorName: { bsonType: 'string' },
            date:       { bsonType: 'date' },
            diagnosis:  { bsonType: 'string', minLength: 1, maxLength: 500 },
            treatment:  { bsonType: 'string', minLength: 1, maxLength: 2000 },
            notes:      { bsonType: 'string', maxLength: 5000 },
            vitals: {
              bsonType: 'object',
              properties: {
                bloodPressure: { bsonType: 'string' },
                temperature: {
                  bsonType: ['double', 'int'],
                  minimum: 30.0,
                  maximum: 45.0,
                  description: 'Температура °C, диапазон 30–45',
                },
                pulse: {
                  bsonType: ['double', 'int'],
                  minimum: 30,
                  maximum: 250,
                  description: 'Пульс уд/мин, диапазон 30–250',
                },
              },
            },
            attachments: { bsonType: 'array', items: { bsonType: 'string' } },
            createdAt:   { bsonType: 'date' },
            updatedAt:   { bsonType: 'date' },
          },
        },
      },
      validationLevel: 'strict',
      validationAction: 'error',
    });
    console.log('✓ Validation set: records');

    // ─────────────────────────────────────────────────────────────
    //  ТЕСТЫ ВАЛИДАЦИИ
    // ─────────────────────────────────────────────────────────────
    console.log('\n─── Testing validation ───\n');

    async function expectFail(label, fn) {
      try {
        await fn();
        console.log(`✗ FAIL — ${label}: документ принят, хотя должен быть отклонён`);
      } catch (e) {
        const msg = e.message ? e.message.slice(0, 90) : String(e);
        console.log(`✓ PASS — ${label}\n         → ${msg}`);
      }
    }

    async function expectPass(label, fn) {
      try {
        const result = await fn();
        console.log(`✓ PASS — ${label}: документ принят`);
        return result;
      } catch (e) {
        const msg = e.message ? e.message.slice(0, 90) : String(e);
        console.log(`✗ FAIL — ${label}: документ отклонён\n         → ${msg}`);
        return null;
      }
    }

    // Тест 1: Недопустимая роль
    await expectFail('user: недопустимая роль "superadmin"', () =>
      db.collection('users').insertOne({
        login: 'bad.role',
        passwordHash: '$2b$10$validHashString1234',
        firstName: 'Плохой', lastName: 'Пользователь',
        role: 'superadmin',
      }),
    );

    // Тест 2: Слишком короткий логин (< 3 символов)
    await expectFail('user: логин "ab" короче 3 символов', () =>
      db.collection('users').insertOne({
        login: 'ab',
        passwordHash: '$2b$10$validHashString1234',
        firstName: 'Плохой', lastName: 'Логин',
        role: 'doctor',
      }),
    );

    // Тест 3: Отсутствует обязательное поле lastName
    await expectFail('user: отсутствует lastName', () =>
      db.collection('users').insertOne({
        login: 'no.lastname',
        passwordHash: '$2b$10$validHashString1234',
        firstName: 'БезФамилии',
        role: 'nurse',
      }),
    );

    // Тест 4: Номер полиса не 16 цифр
    await expectFail('patient: policyNumber "123" (< 16 цифр)', () =>
      db.collection('patients').insertOne({
        firstName: 'Тест', lastName: 'Пациент',
        birthDate: new Date('1990-01-01'),
        policyNumber: '123',
        phone: '+79111222333',
      }),
    );

    // Тест 5: Неверный формат телефона
    await expectFail('patient: phone "89111222333" (без +7)', () =>
      db.collection('patients').insertOne({
        firstName: 'Тест', lastName: 'Пациент',
        birthDate: new Date('1990-01-01'),
        policyNumber: '9999888877776666',
        phone: '89111222333',
      }),
    );

    // Тест 6: Недопустимая группа крови
    await expectFail('patient: bloodType "C+"', () =>
      db.collection('patients').insertOne({
        firstName: 'Тест', lastName: 'Пациент',
        birthDate: new Date('1990-01-01'),
        policyNumber: '8888777766665555',
        phone: '+79222333444',
        bloodType: 'C+',
      }),
    );

    // Тест 7: Температура вне диапазона (> 45)
    await expectFail('record: temperature 50.0 (max 45)', () =>
      db.collection('records').insertOne({
        patientId: new ObjectId(),
        doctorId: new ObjectId(),
        date: new Date(),
        diagnosis: 'Тест',
        treatment: 'Тест',
        vitals: { temperature: 50.0, pulse: 72.0 },
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
    );

    // Тест 8: Пульс вне диапазона (> 250)
    await expectFail('record: pulse 300 (max 250)', () =>
      db.collection('records').insertOne({
        patientId: new ObjectId(),
        doctorId: new ObjectId(),
        date: new Date(),
        diagnosis: 'Тест',
        treatment: 'Тест',
        vitals: { temperature: 36.6, pulse: 300.0 },
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
    );

    // Тест 9: Корректный пользователь — должен быть принят
    const validUser = await expectPass('user: корректный документ', () =>
      db.collection('users').insertOne({
        login: 'dr.valid',
        passwordHash: '$2b$10$validHashString1234',
        firstName: 'Валидный', lastName: 'Доктор',
        role: 'doctor',
        createdAt: new Date(),
      }),
    );

    // Тест 10: Корректный пациент — должен быть принят
    const validPatient = await expectPass('patient: корректный документ', () =>
      db.collection('patients').insertOne({
        firstName: 'Валидный', lastName: 'Пациент', middleName: 'Валидович',
        birthDate: new Date('1985-06-15'),
        policyNumber: '7777666655554444',
        phone: '+79333444555',
        address: { city: 'Москва', street: 'ул. Валидная, 1', apartment: '1' },
        bloodType: 'O+',
        allergies: [],
        chronicConditions: [],
        registeredAt: new Date(),
      }),
    );

    // Очистка тестовых документов
    if (validUser) await db.collection('users').deleteOne({ _id: validUser.insertedId });
    if (validPatient) await db.collection('patients').deleteOne({ _id: validPatient.insertedId });

    console.log('\nValidation setup and tests complete!');
  } finally {
    await client.close();
  }
}

setup().catch((err) => {
  console.error('Validation setup failed:', err);
  process.exit(1);
});
