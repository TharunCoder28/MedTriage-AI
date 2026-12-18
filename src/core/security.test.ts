import test from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, verifyPassword, signJwt, verifyJwt, encryptSensitiveField, decryptSensitiveField } from '../../server/security';
import { UserRole } from './types';

test('Password hashing and verification uses scrypt and rejects invalid passwords', () => {
  const hashed = hashPassword('ClinicalPass!2026');
  assert.equal(verifyPassword('ClinicalPass!2026', hashed), true);
  assert.equal(verifyPassword('WrongPassword', hashed), false);
});

test('JWT signing and verification enforces integrity and claims', () => {
  const token = signJwt({
    sub: 'USR-TEST-1',
    email: 'patient@example.com',
    role: UserRole.PATIENT,
    fullName: 'Test Patient',
  });
  const decoded = verifyJwt(token);
  assert.ok(decoded);
  assert.equal(decoded.sub, 'USR-TEST-1');
  assert.equal(decoded.role, UserRole.PATIENT);

  // Tampered token must fail
  const tampered = token.slice(0, -4) + 'AAAA';
  assert.equal(verifyJwt(tampered), null);
});

test('AES-256-GCM field encryption round-trips sensitive clinical notes', () => {
  const note = 'Patient reports penicillin allergy and mild seasonal asthma.';
  const encrypted = encryptSensitiveField(note);
  assert.notEqual(encrypted, note);
  assert.equal(encrypted.split(':').length, 3);
  assert.equal(decryptSensitiveField(encrypted), note);
});
