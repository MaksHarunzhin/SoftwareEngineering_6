'use strict';

// Скрипт заполнения MongoDB тестовыми данными.
// Запуск: node data.js
// Или с явным URL: MONGO_URL=mongodb://epic_user:epic_pass@localhost:27017/epic_db?authSource=epic_db node data.js

const { MongoClient } = require('mongodb');

const MONGO_URL = process.env.MONGO_URL ||
  'mongodb://epic_user:epic_pass@localhost:27017/epic_db?authSource=epic_db';

async function seed() {
  const client = new MongoClient(MONGO_URL);

  try {
    await client.connect();
    console.log('Connected to MongoDB');

    const db = client.db('epic_db');

    // Очистка коллекций перед заполнением
    await db.collection('sessions').deleteMany({});
    await db.collection('records').deleteMany({});
    await db.collection('patients').deleteMany({});
    await db.collection('users').deleteMany({});
    console.log('Collections cleared');

    // ─────────────────────────── USERS ───────────────────────────
    const users = [
      {
        login: 'admin.root',
        passwordHash: '$2b$10$aLongHashedPasswordString01',
        firstName: 'Алексей', lastName: 'Попов',
        role: 'admin', createdAt: new Date('2024-01-01'),
      },
      {
        login: 'dr.ivanov',
        passwordHash: '$2b$10$aLongHashedPasswordString02',
        firstName: 'Иван', lastName: 'Иванов',
        role: 'doctor', createdAt: new Date('2024-01-02'),
      },
      {
        login: 'dr.petrov',
        passwordHash: '$2b$10$aLongHashedPasswordString03',
        firstName: 'Пётр', lastName: 'Петров',
        role: 'doctor', createdAt: new Date('2024-01-03'),
      },
      {
        login: 'dr.sidorov',
        passwordHash: '$2b$10$aLongHashedPasswordString04',
        firstName: 'Сидор', lastName: 'Сидоров',
        role: 'doctor', createdAt: new Date('2024-01-04'),
      },
      {
        login: 'nurse.anna',
        passwordHash: '$2b$10$aLongHashedPasswordString05',
        firstName: 'Анна', lastName: 'Смирнова',
        role: 'nurse', createdAt: new Date('2024-01-05'),
      },
      {
        login: 'nurse.maria',
        passwordHash: '$2b$10$aLongHashedPasswordString06',
        firstName: 'Мария', lastName: 'Кузнецова',
        role: 'nurse', createdAt: new Date('2024-01-06'),
      },
      {
        login: 'dr.kozlov',
        passwordHash: '$2b$10$aLongHashedPasswordString07',
        firstName: 'Дмитрий', lastName: 'Козлов',
        role: 'doctor', createdAt: new Date('2024-01-07'),
      },
      {
        login: 'dr.novak',
        passwordHash: '$2b$10$aLongHashedPasswordString08',
        firstName: 'Николай', lastName: 'Новак',
        role: 'doctor', createdAt: new Date('2024-01-08'),
      },
      {
        login: 'nurse.elena',
        passwordHash: '$2b$10$aLongHashedPasswordString09',
        firstName: 'Елена', lastName: 'Волкова',
        role: 'nurse', createdAt: new Date('2024-01-09'),
      },
      {
        login: 'dr.morozov',
        passwordHash: '$2b$10$aLongHashedPasswordString10',
        firstName: 'Андрей', lastName: 'Морозов',
        role: 'doctor', createdAt: new Date('2024-01-10'),
      },
    ];

    const usersResult = await db.collection('users').insertMany(users);
    const userIds = Object.values(usersResult.insertedIds);
    console.log(`Inserted ${usersResult.insertedCount} users`);

    // ─────────────────────────── PATIENTS ────────────────────────
    const patients = [
      {
        firstName: 'Алексей', lastName: 'Фёдоров', middleName: 'Иванович',
        birthDate: new Date('1985-03-12'), policyNumber: '1234567890123456', phone: '+79001112233',
        address: { city: 'Москва', street: 'ул. Ленина, 12', apartment: '45' },
        bloodType: 'A+', allergies: ['пенициллин'], chronicConditions: ['гипертония'],
        registeredAt: new Date('2024-02-01'),
      },
      {
        firstName: 'Наталья', lastName: 'Орлова', middleName: 'Сергеевна',
        birthDate: new Date('1990-07-25'), policyNumber: '2345678901234567', phone: '+79002223344',
        address: { city: 'Санкт-Петербург', street: 'пр. Невский, 100', apartment: '3' },
        bloodType: 'B-', allergies: [], chronicConditions: ['гипертония'],
        registeredAt: new Date('2024-02-05'),
      },
      {
        firstName: 'Михаил', lastName: 'Зайцев', middleName: 'Петрович',
        birthDate: new Date('1978-11-03'), policyNumber: '3456789012345678', phone: '+79003334455',
        address: { city: 'Москва', street: 'ул. Пушкина, 5', apartment: '12' },
        bloodType: 'O+', allergies: ['аспирин', 'ибупрофен'], chronicConditions: [],
        registeredAt: new Date('2024-02-10'),
      },
      {
        firstName: 'Ольга', lastName: 'Белова', middleName: 'Андреевна',
        birthDate: new Date('2000-01-15'), policyNumber: '4567890123456789', phone: '+79004445566',
        address: { city: 'Екатеринбург', street: 'ул. Мира, 3', apartment: '77' },
        bloodType: 'AB+', allergies: [], chronicConditions: [],
        registeredAt: new Date('2024-02-15'),
      },
      {
        firstName: 'Сергей', lastName: 'Громов', middleName: 'Николаевич',
        birthDate: new Date('1965-06-30'), policyNumber: '5678901234567890', phone: '+79005556677',
        address: { city: 'Новосибирск', street: 'пр. Красный, 8', apartment: '2' },
        bloodType: 'A-', allergies: ['сульфаниламиды'], chronicConditions: ['диабет 2 типа', 'гипертония'],
        registeredAt: new Date('2024-03-01'),
      },
      {
        firstName: 'Татьяна', lastName: 'Лебедева', middleName: 'Владимировна',
        birthDate: new Date('1992-09-18'), policyNumber: '6789012345678901', phone: '+79006667788',
        address: { city: 'Казань', street: 'ул. Баумана, 22', apartment: '15' },
        bloodType: 'B+', allergies: [], chronicConditions: ['мигрень'],
        registeredAt: new Date('2024-03-05'),
      },
      {
        firstName: 'Владимир', lastName: 'Тихонов', middleName: 'Алексеевич',
        birthDate: new Date('1958-12-01'), policyNumber: '7890123456789012', phone: '+79007778899',
        address: { city: 'Москва', street: 'ул. Садовая, 9', apartment: '33' },
        bloodType: 'O-', allergies: [], chronicConditions: ['артрит', 'гипертония'],
        registeredAt: new Date('2024-03-10'),
      },
      {
        firstName: 'Екатерина', lastName: 'Макарова', middleName: 'Дмитриевна',
        birthDate: new Date('1995-04-22'), policyNumber: '8901234567890123', phone: '+79008889900',
        address: { city: 'Самара', street: 'ул. Победы, 1', apartment: '101' },
        bloodType: 'A+', allergies: ['латекс'], chronicConditions: ['анемия'],
        registeredAt: new Date('2024-03-15'),
      },
      {
        firstName: 'Андрей', lastName: 'Соколов', middleName: 'Михайлович',
        birthDate: new Date('1982-08-14'), policyNumber: '9012345678901234', phone: '+79009990011',
        address: { city: 'Ростов-на-Дону', street: 'пр. Кировский, 14', apartment: '8' },
        bloodType: 'B+', allergies: [], chronicConditions: [],
        registeredAt: new Date('2024-03-20'),
      },
      {
        firstName: 'Ирина', lastName: 'Васильева', middleName: 'Олеговна',
        birthDate: new Date('1970-02-28'), policyNumber: '0123456789012345', phone: '+79000001122',
        address: { city: 'Нижний Новгород', street: 'ул. Горького, 7', apartment: '19' },
        bloodType: 'AB-', allergies: [], chronicConditions: ['гастрит'],
        registeredAt: new Date('2024-03-25'),
      },
    ];

    const patientsResult = await db.collection('patients').insertMany(patients);
    const patientIds = Object.values(patientsResult.insertedIds);
    console.log(`Inserted ${patientsResult.insertedCount} patients`);

    // ─────────────────────────── RECORDS ─────────────────────────
    const mkSnap = (p) => ({ firstName: p.firstName, lastName: p.lastName, middleName: p.middleName });
    const mkDoc  = (u) => `${u.firstName} ${u.lastName}`;

    const records = [
      {
        patientId: patientIds[0], patientSnapshot: mkSnap(patients[0]),
        doctorId: userIds[1], doctorName: mkDoc(users[1]),
        date: new Date('2026-01-10'), diagnosis: 'ОРВИ',
        treatment: 'Постельный режим, обильное питьё', notes: 'Повторный приём через 5 дней',
        vitals: { bloodPressure: '120/80', temperature: 38.5, pulse: 88 },
        attachments: [], createdAt: new Date('2026-01-10'), updatedAt: new Date('2026-01-10'),
      },
      {
        patientId: patientIds[1], patientSnapshot: mkSnap(patients[1]),
        doctorId: userIds[2], doctorName: mkDoc(users[2]),
        date: new Date('2026-01-15'), diagnosis: 'Гипертония',
        treatment: 'Антигипертензивные препараты', notes: 'Контроль АД ежедневно',
        vitals: { bloodPressure: '160/100', temperature: 36.6, pulse: 90 },
        attachments: [], createdAt: new Date('2026-01-15'), updatedAt: new Date('2026-01-15'),
      },
      {
        patientId: patientIds[2], patientSnapshot: mkSnap(patients[2]),
        doctorId: userIds[1], doctorName: mkDoc(users[1]),
        date: new Date('2026-01-20'), diagnosis: 'Грипп',
        treatment: 'Антивирусные препараты', notes: 'Больничный на 7 дней',
        vitals: { bloodPressure: '115/75', temperature: 39.2, pulse: 95 },
        attachments: [], createdAt: new Date('2026-01-20'), updatedAt: new Date('2026-01-20'),
      },
      {
        patientId: patientIds[3], patientSnapshot: mkSnap(patients[3]),
        doctorId: userIds[3], doctorName: mkDoc(users[3]),
        date: new Date('2026-02-01'), diagnosis: 'Бронхит',
        treatment: 'Антибиотики, ингаляции', notes: 'Рентген через 2 недели',
        vitals: { bloodPressure: '110/70', temperature: 37.8, pulse: 82 },
        attachments: ['xray_20260215.jpg'], createdAt: new Date('2026-02-01'), updatedAt: new Date('2026-02-01'),
      },
      {
        patientId: patientIds[4], patientSnapshot: mkSnap(patients[4]),
        doctorId: userIds[2], doctorName: mkDoc(users[2]),
        date: new Date('2026-02-10'), diagnosis: 'Диабет 2 типа',
        treatment: 'Метформин 500мг, диета', notes: 'Анализ крови через месяц',
        vitals: { bloodPressure: '140/90', temperature: 36.7, pulse: 76 },
        attachments: ['blood_test_20260210.pdf'], createdAt: new Date('2026-02-10'), updatedAt: new Date('2026-02-10'),
      },
      {
        patientId: patientIds[5], patientSnapshot: mkSnap(patients[5]),
        doctorId: userIds[6], doctorName: mkDoc(users[6]),
        date: new Date('2026-02-14'), diagnosis: 'Мигрень',
        treatment: 'Суматриптан при приступах', notes: 'МРТ головного мозга',
        vitals: { bloodPressure: '125/80', temperature: 36.5, pulse: 70 },
        attachments: [], createdAt: new Date('2026-02-14'), updatedAt: new Date('2026-02-14'),
      },
      {
        patientId: patientIds[6], patientSnapshot: mkSnap(patients[6]),
        doctorId: userIds[1], doctorName: mkDoc(users[1]),
        date: new Date('2026-02-20'), diagnosis: 'Артрит',
        treatment: 'НПВП, физиотерапия', notes: 'Консультация ревматолога',
        vitals: { bloodPressure: '135/85', temperature: 36.6, pulse: 72 },
        attachments: [], createdAt: new Date('2026-02-20'), updatedAt: new Date('2026-02-20'),
      },
      {
        patientId: patientIds[7], patientSnapshot: mkSnap(patients[7]),
        doctorId: userIds[7], doctorName: mkDoc(users[7]),
        date: new Date('2026-03-05'), diagnosis: 'Анемия',
        treatment: 'Препараты железа, витамин B12', notes: 'ОАК через 3 недели',
        vitals: { bloodPressure: '100/65', temperature: 36.4, pulse: 92 },
        attachments: ['lab_20260305.pdf'], createdAt: new Date('2026-03-05'), updatedAt: new Date('2026-03-05'),
      },
      {
        patientId: patientIds[8], patientSnapshot: mkSnap(patients[8]),
        doctorId: userIds[3], doctorName: mkDoc(users[3]),
        date: new Date('2026-03-12'), diagnosis: 'Пневмония',
        treatment: 'Антибиотики внутривенно', notes: 'Госпитализация',
        vitals: { bloodPressure: '118/78', temperature: 39.8, pulse: 100 },
        attachments: ['chest_xray_20260312.jpg'], createdAt: new Date('2026-03-12'), updatedAt: new Date('2026-03-12'),
      },
      {
        patientId: patientIds[9], patientSnapshot: mkSnap(patients[9]),
        doctorId: userIds[2], doctorName: mkDoc(users[2]),
        date: new Date('2026-03-20'), diagnosis: 'Гастрит',
        treatment: 'Омепразол, диета', notes: 'Гастроскопия через месяц',
        vitals: { bloodPressure: '122/82', temperature: 36.6, pulse: 74 },
        attachments: [], createdAt: new Date('2026-03-20'), updatedAt: new Date('2026-03-20'),
      },
      {
        patientId: patientIds[0], patientSnapshot: mkSnap(patients[0]),
        doctorId: userIds[6], doctorName: mkDoc(users[6]),
        date: new Date('2026-03-25'), diagnosis: 'Синусит',
        treatment: 'Промывание носа, антибиотики', notes: 'ЛОР через 10 дней',
        vitals: { bloodPressure: '118/76', temperature: 37.5, pulse: 80 },
        attachments: [], createdAt: new Date('2026-03-25'), updatedAt: new Date('2026-03-25'),
      },
      {
        patientId: patientIds[2], patientSnapshot: mkSnap(patients[2]),
        doctorId: userIds[7], doctorName: mkDoc(users[7]),
        date: new Date('2026-04-01'), diagnosis: 'Остеохондроз',
        treatment: 'Массаж, лечебная физкультура', notes: 'МРТ позвоночника',
        vitals: { bloodPressure: '128/84', temperature: 36.6, pulse: 68 },
        attachments: [], createdAt: new Date('2026-04-01'), updatedAt: new Date('2026-04-01'),
      },
    ];

    const recordsResult = await db.collection('records').insertMany(records);
    console.log(`Inserted ${recordsResult.insertedCount} records`);

    // ─────────────────────────── INDEXES ─────────────────────────
    await db.collection('users').createIndex({ login: 1 }, { unique: true });
    await db.collection('users').createIndex({ lastName: 1, firstName: 1 });

    await db.collection('patients').createIndex({ policyNumber: 1 }, { unique: true });
    await db.collection('patients').createIndex({ lastName: 1, firstName: 1, middleName: 1 });

    await db.collection('records').createIndex({ patientId: 1, date: -1 });
    await db.collection('records').createIndex({ doctorId: 1 });
    await db.collection('records').createIndex({ date: -1 });

    console.log('Indexes created');
    console.log('\nSeeding complete!');
  } finally {
    await client.close();
  }
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
