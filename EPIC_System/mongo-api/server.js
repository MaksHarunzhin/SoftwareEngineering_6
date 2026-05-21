'use strict';

const express   = require('express');
const { MongoClient, ObjectId } = require('mongodb');
const crypto    = require('crypto');

const app  = express();
app.use(express.json());

const MONGO_URL = process.env.MONGO_URL ||
  'mongodb://epic_user:epic_pass@mongodb:27017/epic_db?authSource=epic_db';
const PORT = process.env.PORT || 3000;

let db;

// ─────────────────────────── Подключение ─────────────────────────────────────

async function connectDB() {
  const client = new MongoClient(MONGO_URL, { serverSelectionTimeoutMS: 10000 });
  await client.connect();
  db = client.db('epic_db');
  console.log('Connected to MongoDB');

  await db.collection('users').createIndex({ login: 1 }, { unique: true });
  await db.collection('patients').createIndex({ policyNumber: 1 }, { unique: true });
  await db.collection('patients').createIndex({ lastName: 1, firstName: 1, middleName: 1 });
  await db.collection('records').createIndex({ patientId: 1, date: -1 });
  await db.collection('sessions').createIndex({ token: 1 }, { unique: true });
  await db.collection('sessions').createIndex({ createdAt: 1 }, { expireAfterSeconds: 86400 });
}

// ─────────────────────────── Helpers ─────────────────────────────────────────

async function requireAuth(req, res) {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return null;
  }
  const token   = auth.slice(7);
  const session = await db.collection('sessions').findOne({ token });
  if (!session) {
    res.status(401).json({ error: 'Invalid or expired token' });
    return null;
  }
  return session.userId;
}

function toId(str) {
  try { return new ObjectId(str); } catch { return null; }
}

// ─────────────────────────── Auth ────────────────────────────────────────────

// POST /api/v1/auth/register — создание нового пользователя
app.post('/api/v1/auth/register', async (req, res) => {
  try {
    const { login, password, first_name, last_name, role } = req.body;
    if (!login || !password || !first_name || !last_name) {
      return res.status(400).json({ error: 'login, password, first_name, last_name are required' });
    }
    if (!['doctor', 'nurse', 'admin'].includes(role)) {
      return res.status(400).json({ error: 'role must be doctor, nurse or admin' });
    }
    const passwordHash = crypto.createHash('sha256').update(password).digest('hex');
    const result = await db.collection('users').insertOne({
      login, passwordHash, firstName: first_name, lastName: last_name, role,
      createdAt: new Date(),
    });
    res.status(201).json({ id: result.insertedId, login });
  } catch (e) {
    if (e.code === 11000) return res.status(409).json({ error: 'Login already taken' });
    res.status(500).json({ error: e.message });
  }
});

// POST /api/v1/auth/login
app.post('/api/v1/auth/login', async (req, res) => {
  try {
    const { login, password } = req.body;
    if (!login || !password) return res.status(400).json({ error: 'login and password required' });
    const user = await db.collection('users').findOne({ login });
    const hash = crypto.createHash('sha256').update(password).digest('hex');
    if (!user || user.passwordHash !== hash) {
      return res.status(401).json({ error: 'Invalid login or password' });
    }
    const token = crypto.randomBytes(24).toString('hex');
    await db.collection('sessions').insertOne({ token, userId: user._id, createdAt: new Date() });
    res.json({ token, user_id: user._id, role: user.role });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// POST /api/v1/auth/logout
app.post('/api/v1/auth/logout', async (req, res) => {
  try {
    const userId = await requireAuth(req, res);
    if (!userId) return;
    const token = req.headers.authorization.slice(7);
    await db.collection('sessions').deleteOne({ token });
    res.json({ message: 'Logged out' });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ─────────────────────────── Users ───────────────────────────────────────────

// GET /api/v1/users?login=xxx  — поиск по логину
// GET /api/v1/users?name=xxx   — поиск по маске имени/фамилии
app.get('/api/v1/users', async (req, res) => {
  try {
    const userId = await requireAuth(req, res);
    if (!userId) return;

    const { login, name } = req.query;

    if (login) {
      const user = await db.collection('users').findOne(
        { login: { $eq: login } },
        { projection: { passwordHash: 0 } },
      );
      if (!user) return res.status(404).json({ error: 'User not found' });
      return res.json(user);
    }

    if (name) {
      const users = await db.collection('users')
        .find({
          $or: [
            { firstName: { $regex: name, $options: 'i' } },
            { lastName:  { $regex: name, $options: 'i' } },
          ],
        }, { projection: { passwordHash: 0 } })
        .toArray();
      return res.json(users);
    }

    res.status(400).json({ error: 'Provide ?login= or ?name=' });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ─────────────────────────── Patients ────────────────────────────────────────

// POST /api/v1/patients — регистрация пациента
app.post('/api/v1/patients', async (req, res) => {
  try {
    const userId = await requireAuth(req, res);
    if (!userId) return;

    const { first_name, last_name, middle_name, birth_date, policy_number, phone } = req.body;
    if (!first_name || !last_name) {
      return res.status(400).json({ error: 'first_name and last_name are required' });
    }
    const result = await db.collection('patients').insertOne({
      firstName: first_name,
      lastName:  last_name,
      middleName: middle_name || '',
      birthDate: birth_date ? new Date(birth_date) : null,
      policyNumber: policy_number || '',
      phone: phone || '',
      address: {},
      allergies: [],
      chronicConditions: [],
      registeredAt: new Date(),
    });
    const patient = await db.collection('patients').findOne({ _id: result.insertedId });
    res.status(201).json(patient);
  } catch (e) {
    if (e.code === 11000) return res.status(409).json({ error: 'Policy number already exists' });
    res.status(500).json({ error: e.message });
  }
});

// GET /api/v1/patients?name=xxx — поиск пациентов по ФИО
app.get('/api/v1/patients', async (req, res) => {
  try {
    const userId = await requireAuth(req, res);
    if (!userId) return;

    const { name } = req.query;
    if (!name) return res.status(400).json({ error: 'Provide ?name=' });

    const patients = await db.collection('patients')
      .find({
        $or: [
          { firstName:  { $regex: name, $options: 'i' } },
          { lastName:   { $regex: name, $options: 'i' } },
          { middleName: { $regex: name, $options: 'i' } },
        ],
      })
      .toArray();
    res.json(patients);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// GET /api/v1/patients/:id — получение пациента по ID
app.get('/api/v1/patients/:id', async (req, res) => {
  try {
    const userId = await requireAuth(req, res);
    if (!userId) return;

    const id = toId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid id' });

    const patient = await db.collection('patients').findOne({ _id: id });
    if (!patient) return res.status(404).json({ error: 'Patient not found' });
    res.json(patient);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ─────────────────────────── Records ─────────────────────────────────────────

// Вспомогательная функция: создаёт запись для пациента
async function createRecord(patientId, doctorId, body, res) {
  const { date, diagnosis, treatment, notes, vitals, attachments } = body;
  if (!diagnosis) {
    res.status(400).json({ error: 'diagnosis is required' });
    return null;
  }
  const patient = await db.collection('patients').findOne({ _id: patientId });
  if (!patient) { res.status(404).json({ error: 'Patient not found' }); return null; }

  const doctor = await db.collection('users').findOne({ _id: doctorId });

  const record = {
    patientId,
    patientSnapshot: {
      firstName:  patient.firstName,
      lastName:   patient.lastName,
      middleName: patient.middleName,
    },
    doctorId,
    doctorName: doctor ? `${doctor.firstName} ${doctor.lastName}` : '',
    date:       date ? new Date(date) : new Date(),
    diagnosis,
    treatment:  treatment || '',
    notes:      notes || '',
    vitals:     vitals || {},
    attachments: attachments || [],
    createdAt:  new Date(),
    updatedAt:  new Date(),
  };

  const result = await db.collection('records').insertOne(record);
  return db.collection('records').findOne({ _id: result.insertedId });
}

// POST /api/v1/records — создание медицинской записи
// GET  /api/v1/records?patient_id=xxx — история записей пациента
app.route('/api/v1/records')
  .post(async (req, res) => {
    try {
      const doctorId = await requireAuth(req, res);
      if (!doctorId) return;

      const patientId = toId(req.body.patient_id);
      if (!patientId) return res.status(400).json({ error: 'Valid patient_id (ObjectId) required' });

      const record = await createRecord(patientId, doctorId, req.body, res);
      if (record) res.status(201).json(record);
    } catch (e) { res.status(500).json({ error: e.message }); }
  })
  .get(async (req, res) => {
    try {
      const userId = await requireAuth(req, res);
      if (!userId) return;

      const { patient_id } = req.query;
      if (!patient_id) return res.status(400).json({ error: 'Provide ?patient_id=' });

      const patientId = toId(patient_id);
      if (!patientId) return res.status(400).json({ error: 'Invalid patient_id' });

      const records = await db.collection('records')
        .find({ patientId })
        .sort({ date: -1 })
        .toArray();
      res.json(records);
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

// GET /api/v1/records/:id — получение записи по коду
app.get('/api/v1/records/:id', async (req, res) => {
  try {
    const userId = await requireAuth(req, res);
    if (!userId) return;

    const id = toId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid id' });

    const record = await db.collection('records').findOne({ _id: id });
    if (!record) return res.status(404).json({ error: 'Record not found' });
    res.json(record);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// GET  /api/v1/patients/:id/records — получение истории записей пациента
// POST /api/v1/patients/:id/records — добавление записи к пациенту
app.route('/api/v1/patients/:id/records')
  .get(async (req, res) => {
    try {
      const userId = await requireAuth(req, res);
      if (!userId) return;

      const patientId = toId(req.params.id);
      if (!patientId) return res.status(400).json({ error: 'Invalid id' });

      const patient = await db.collection('patients').findOne({ _id: patientId });
      if (!patient) return res.status(404).json({ error: 'Patient not found' });

      const records = await db.collection('records')
        .find({ patientId })
        .sort({ date: -1 })
        .toArray();
      res.json(records);
    } catch (e) { res.status(500).json({ error: e.message }); }
  })
  .post(async (req, res) => {
    try {
      const doctorId = await requireAuth(req, res);
      if (!doctorId) return;

      const patientId = toId(req.params.id);
      if (!patientId) return res.status(400).json({ error: 'Invalid id' });

      const record = await createRecord(patientId, doctorId, req.body, res);
      if (record) res.status(201).json(record);
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

// ─────────────────────────── Health-check ────────────────────────────────────

app.get('/health', (_req, res) => res.json({ status: 'ok', db: 'mongodb' }));

// ─────────────────────────── Start ───────────────────────────────────────────

connectDB()
  .then(() => app.listen(PORT, () => console.log(`mongo-api listening on :${PORT}`)))
  .catch((err) => { console.error('DB connect failed:', err); process.exit(1); });
