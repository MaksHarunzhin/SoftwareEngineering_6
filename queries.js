'use strict';

// MongoDB CRUD-запросы для EPIC Medical Records System.
// Запуск: node queries.js
// Или с явным URL: MONGO_URL=mongodb://epic_user:epic_pass@localhost:27017/epic_db?authSource=epic_db node queries.js

const { MongoClient, ObjectId } = require('mongodb');

const MONGO_URL = process.env.MONGO_URL ||
  'mongodb://epic_user:epic_pass@localhost:27017/epic_db?authSource=epic_db';

async function run() {
  const client = new MongoClient(MONGO_URL);

  try {
    await client.connect();
    const db = client.db('epic_db');
    console.log('Connected. Running queries...\n');

    // ═══════════════════════════════════════════════════════════════
    //  CREATE
    // ═══════════════════════════════════════════════════════════════
    console.log('─── CREATE ───');

    // 1. Создание нового пользователя
    const { insertedId: newUserId } = await db.collection('users').insertOne({
      login: 'dr.test',
      passwordHash: '$2b$10$testHashedPassword1234567',
      firstName: 'Тест',
      lastName: 'Врачов',
      role: 'doctor',
      createdAt: new Date(),
    });
    console.log('1. insertOne user →', newUserId);

    // 2. Создание пациента (с вложенным адресом и массивами)
    const { insertedId: newPatientId } = await db.collection('patients').insertOne({
      firstName: 'Тест',
      lastName: 'Пациентов',
      middleName: 'Тестович',
      birthDate: new Date('1990-05-15'),
      policyNumber: '1111222233334444',
      phone: '+79111222333',
      address: { city: 'Москва', street: 'ул. Тестовая, 1', apartment: '1' },
      bloodType: 'O+',
      allergies: [],
      chronicConditions: [],
      registeredAt: new Date(),
    });
    console.log('2. insertOne patient →', newPatientId);

    // 3. Создание медицинской записи (с вложенными vitals)
    const { insertedId: newRecordId } = await db.collection('records').insertOne({
      patientId: newPatientId,
      patientSnapshot: { firstName: 'Тест', lastName: 'Пациентов', middleName: 'Тестович' },
      doctorId: newUserId,
      doctorName: 'Тест Врачов',
      date: new Date(),
      diagnosis: 'Тестовый диагноз',
      treatment: 'Тестовое лечение',
      notes: 'Тестовые заметки',
      vitals: { bloodPressure: '120/80', temperature: 36.6, pulse: 72 },
      attachments: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    console.log('3. insertOne record →', newRecordId);

    // ═══════════════════════════════════════════════════════════════
    //  READ
    // ═══════════════════════════════════════════════════════════════
    console.log('\n─── READ ───');

    // 4. Поиск пользователя по точному логину ($eq)
    const byLogin = await db.collection('users')
      .findOne({ login: { $eq: 'dr.ivanov' } });
    console.log('4. findOne login=dr.ivanov →', byLogin?.firstName, byLogin?.lastName);

    // 5. Поиск пользователей по маске имени или фамилии ($or + $regex)
    const byName = await db.collection('users')
      .find({
        $or: [
          { firstName: { $regex: 'Ива', $options: 'i' } },
          { lastName:  { $regex: 'Ива', $options: 'i' } },
        ],
      })
      .toArray();
    console.log('5. find name~"Ива" →', byName.map((u) => `${u.firstName} ${u.lastName}`));

    // 6. Поиск пациента по ФИО ($and + $regex)
    const byFullName = await db.collection('patients')
      .find({
        $and: [
          { lastName:  { $regex: 'Фёдоров', $options: 'i' } },
          { firstName: { $regex: 'Алексей', $options: 'i' } },
        ],
      })
      .toArray();
    console.log('6. find patient Фёдоров Алексей →', byFullName.map((p) => `${p.lastName} ${p.firstName} ${p.middleName}`));

    // 7. История записей конкретного пациента (sort DESC по дате)
    const fedorov = await db.collection('patients').findOne({ lastName: 'Фёдоров' });
    const patientRecords = await db.collection('records')
      .find({ patientId: fedorov._id })
      .sort({ date: -1 })
      .toArray();
    console.log('7. records for Фёдоров →', patientRecords.map((r) => `${r.diagnosis} (${r.date.toISOString().slice(0, 10)})`));

    // 8. Получение записи по ID
    const recordById = await db.collection('records').findOne({ _id: newRecordId });
    console.log('8. findOne record by _id →', recordById?.diagnosis);

    // 9. Пациенты с хроническими болезнями ($in)
    const chronicPatients = await db.collection('patients')
      .find({ chronicConditions: { $in: ['гипертония', 'диабет 2 типа'] } })
      .toArray();
    console.log('9. patients with hypertension/diabetes →', chronicPatients.map((p) => p.lastName));

    // 10. Записи с температурой > 38 ($gt)
    const fever = await db.collection('records')
      .find({ 'vitals.temperature': { $gt: 38 } })
      .toArray();
    console.log('10. records temp>38 →', fever.map((r) => `${r.diagnosis}: ${r.vitals.temperature}°C`));

    // 11. Записи за февраль 2026 ($gte + $lte)
    const feb = await db.collection('records')
      .find({ date: { $gte: new Date('2026-02-01'), $lte: new Date('2026-02-28') } })
      .sort({ date: 1 })
      .toArray();
    console.log('11. Feb-2026 records →', feb.map((r) => r.diagnosis));

    // 12. Только врачи ($ne для фильтрации не-докторов, используем $eq: 'doctor')
    const doctors = await db.collection('users')
      .find({ role: 'doctor' })
      .project({ login: 1, firstName: 1, lastName: 1, _id: 0 })
      .toArray();
    console.log('12. doctors →', doctors.map((d) => d.login));

    // 13. Пациенты без аллергий (пустой массив)
    const noAllergy = await db.collection('patients')
      .find({ allergies: { $eq: [] } })
      .toArray();
    console.log('13. patients no allergies →', noAllergy.map((p) => p.lastName));

    // 14. Пациенты из Москвы (вложенное поле)
    const muscovites = await db.collection('patients')
      .find({ 'address.city': 'Москва' })
      .toArray();
    console.log('14. patients from Москва →', muscovites.map((p) => p.lastName));

    // ═══════════════════════════════════════════════════════════════
    //  UPDATE
    // ═══════════════════════════════════════════════════════════════
    console.log('\n─── UPDATE ───');

    // 15. Обновить телефон пациента ($set)
    const upPhone = await db.collection('patients').updateOne(
      { _id: newPatientId },
      { $set: { phone: '+79999999999', 'address.city': 'Санкт-Петербург' } },
    );
    console.log('15. updateOne phone+city →', upPhone.modifiedCount, 'modified');

    // 16. Добавить аллергию ($push)
    const pushAllergy = await db.collection('patients').updateOne(
      { _id: newPatientId },
      { $push: { allergies: 'аспирин' } },
    );
    console.log('16. $push allergies →', pushAllergy.modifiedCount, 'modified');

    // 17. Добавить аллергию без дубликатов ($addToSet)
    const addToSet = await db.collection('patients').updateOne(
      { _id: newPatientId },
      { $addToSet: { allergies: 'аспирин' } },
    );
    console.log('17. $addToSet allergies (dup) →', addToSet.modifiedCount, 'modified (0 = no dup added)');

    // 18. Удалить аллергию ($pull)
    const pullAllergy = await db.collection('patients').updateOne(
      { _id: newPatientId },
      { $pull: { allergies: 'аспирин' } },
    );
    console.log('18. $pull allergies →', pullAllergy.modifiedCount, 'modified');

    // 19. Обновить notes в записи ($set + updatedAt)
    const upNotes = await db.collection('records').updateOne(
      { _id: newRecordId },
      { $set: { notes: 'Обновлённые заметки после консультации', updatedAt: new Date() } },
    );
    console.log('19. updateOne record notes →', upNotes.modifiedCount, 'modified');

    // 20. Обновить хеш пароля всем медсёстрам ($regex на роль, updateMany)
    const upNurses = await db.collection('users').updateMany(
      { role: { $eq: 'nurse' } },
      { $set: { passwordHash: '$2b$10$newHashForAllNurses' } },
    );
    console.log('20. updateMany nurses passwordHash →', upNurses.modifiedCount, 'modified');

    // 21. Добавить вложение к записи ($push в attachments)
    const pushFile = await db.collection('records').updateOne(
      { _id: newRecordId },
      { $push: { attachments: 'mri_20260423.jpg' } },
    );
    console.log('21. $push attachment →', pushFile.modifiedCount, 'modified');

    // ═══════════════════════════════════════════════════════════════
    //  DELETE
    // ═══════════════════════════════════════════════════════════════
    console.log('\n─── DELETE ───');

    // 22. Удалить тестовую запись
    const delRecord = await db.collection('records').deleteOne({ _id: newRecordId });
    console.log('22. deleteOne record →', delRecord.deletedCount, 'deleted');

    // 23. Удалить тестового пациента
    const delPatient = await db.collection('patients').deleteOne({ _id: newPatientId });
    console.log('23. deleteOne patient →', delPatient.deletedCount, 'deleted');

    // 24. Удалить тестового пользователя
    const delUser = await db.collection('users').deleteOne({ _id: newUserId });
    console.log('24. deleteOne user →', delUser.deletedCount, 'deleted');

    // 25. Удалить записи несуществующего пациента (deleteMany — 0 результат)
    const delMany = await db.collection('records')
      .deleteMany({ 'patientSnapshot.lastName': 'НесуществующийПациент' });
    console.log('25. deleteMany ghost patient records →', delMany.deletedCount, 'deleted');

    // ═══════════════════════════════════════════════════════════════
    //  AGGREGATION
    // ═══════════════════════════════════════════════════════════════
    console.log('\n─── AGGREGATION ───');

    // 26. Статистика по диагнозам: количество случаев + средняя температура
    const diagStats = await db.collection('records').aggregate([
      {
        $group: {
          _id: '$diagnosis',
          cases: { $sum: 1 },
          avgTemp: { $avg: '$vitals.temperature' },
          maxTemp: { $max: '$vitals.temperature' },
        },
      },
      { $sort: { cases: -1 } },
      {
        $project: {
          _id: 0,
          diagnosis: '$_id',
          cases: 1,
          avgTemp: { $round: ['$avgTemp', 1] },
          maxTemp: 1,
        },
      },
    ]).toArray();
    console.log('26. diagnosis stats:');
    diagStats.forEach((d) =>
      console.log(`    ${d.diagnosis}: ${d.cases} cases, avg ${d.avgTemp}°C, max ${d.maxTemp}°C`));

    // 27. Нагрузка врачей: количество записей на каждого врача
    const doctorLoad = await db.collection('records').aggregate([
      {
        $group: {
          _id: '$doctorId',
          doctorName: { $first: '$doctorName' },
          recordsCount: { $sum: 1 },
          uniquePatients: { $addToSet: '$patientId' },
        },
      },
      {
        $project: {
          _id: 0,
          doctorName: 1,
          recordsCount: 1,
          uniquePatientsCount: { $size: '$uniquePatients' },
        },
      },
      { $sort: { recordsCount: -1 } },
    ]).toArray();
    console.log('27. doctor workload:');
    doctorLoad.forEach((d) =>
      console.log(`    ${d.doctorName}: ${d.recordsCount} records, ${d.uniquePatientsCount} patients`));

    // 28. Записи за март 2026, сгруппированные по доктору ($match + $group)
    const marchByDoc = await db.collection('records').aggregate([
      { $match: { date: { $gte: new Date('2026-03-01'), $lt: new Date('2026-04-01') } } },
      { $group: { _id: '$doctorName', count: { $sum: 1 }, diagnoses: { $push: '$diagnosis' } } },
      { $sort: { count: -1 } },
    ]).toArray();
    console.log('28. March-2026 by doctor:');
    marchByDoc.forEach((d) => console.log(`    ${d._id}: ${d.count} → ${d.diagnoses.join(', ')}`));

    console.log('\nAll queries done!');
  } finally {
    await client.close();
  }
}

run().catch((err) => {
  console.error('Queries failed:', err);
  process.exit(1);
});
