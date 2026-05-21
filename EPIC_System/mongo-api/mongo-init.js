db = db.getSiblingDB('epic_db');

db.createUser({
  user: 'epic_user',
  pwd: 'epic_pass',
  roles: [
    { role: 'readWrite', db: 'epic_db' },
    { role: 'dbAdmin',   db: 'epic_db' },
  ],
});

db.createCollection('users');
db.createCollection('patients');
db.createCollection('records');
db.createCollection('sessions');

print('MongoDB initialized: epic_db created with user epic_user');
