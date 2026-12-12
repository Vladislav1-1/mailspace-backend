const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');

const PRIORITY_BY_TYPE = {
  transactional: 'high',
  promo: 'normal',
  newsletter: 'low'
};

const normalizeTag = (val) => {
  const s = (val || '').toString().trim().toLowerCase();
  if (s === 'vip' || s.includes('vip')) return 'vip';
  if (s === 'newsletter' || s.includes('новост')) return 'newsletter';
  if (s === 'partners' || s.includes('партн')) return 'partners';
  return 'clients';
};

const normalizeStatus = (val) => {
  const s = (val || '').toString().trim().toLowerCase();
  if (s === 'unsubscribed' || s.includes('отпис')) return 'unsubscribed';
  return 'active';
};

test('Приоритет рассылки корректно определяется по типу', () => {
  assert.equal(PRIORITY_BY_TYPE.transactional, 'high');
  assert.equal(PRIORITY_BY_TYPE.promo, 'normal');
  assert.equal(PRIORITY_BY_TYPE.newsletter, 'low');
});

test('Нормализация категорий подписчиков работает для кириллицы и латиницы', () => {
  assert.equal(normalizeTag('VIP-клиенты'), 'vip');
  assert.equal(normalizeTag('Новости'), 'newsletter');
  assert.equal(normalizeTag('Партнеры'), 'partners');
  assert.equal(normalizeTag('Клиенты'), 'clients');
});

test('Нормализация статуса подписки корректно распознает отписавшихся', () => {
  assert.equal(normalizeStatus('Отписан'), 'unsubscribed');
  assert.equal(normalizeStatus('unsubscribed'), 'unsubscribed');
  assert.equal(normalizeStatus('Подписан'), 'active');
});

test('Хеширование пароля bcrypt и проверка совпадения работают корректно', async () => {
  const rawPassword = 'SecretPassword123';
  const hash = await bcrypt.hash(rawPassword, 6);
  assert.notEqual(hash, rawPassword);
  const valid = await bcrypt.compare(rawPassword, hash);
  const invalid = await bcrypt.compare('WrongPass', hash);
  assert.equal(valid, true);
  assert.equal(invalid, false);
});

test('Генерация и проверка JWT-токена сохраняют роль и имя пользователя', () => {
  const secret = 'test_secret_key';
  const token = jwt.sign({ id: 1, username: 'vlad_admin', role: 'admin' }, secret, { expiresIn: '1h' });
  const decoded = jwt.verify(token, secret);
  assert.equal(decoded.username, 'vlad_admin');
  assert.equal(decoded.role, 'admin');
});

test('Проверка недопустимого JWT-токена вызывает ошибку верификации', () => {
  assert.throws(() => {
    jwt.verify('invalid.token.string', 'test_secret_key');
  });
});