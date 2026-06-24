// tests/reminderUtils.test.js

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  generateShortId,
  parseIntervalToMs,
  formatTimeRemaining,
  MAX_REMINDERS_PER_USER,
  MAX_SCHEDULES_PER_GUILD,
  INTERVAL_MS,
} from '../src/utils/reminderUtils.js';

// ──────────────────────────────────────────────────────────────
// generateShortId
// ──────────────────────────────────────────────────────────────

test('generateShortId returns a 6-character hex string', () => {
  const id = generateShortId();
  assert.match(id, /^[0-9a-f]{6}$/);
});

test('generateShortId produces unique values', () => {
  const ids = new Set(Array.from({ length: 50 }, () => generateShortId()));
  assert.ok(ids.size > 40, 'Expected mostly unique IDs over 50 generations');
});

// ──────────────────────────────────────────────────────────────
// parseIntervalToMs
// ──────────────────────────────────────────────────────────────

test('parseIntervalToMs returns correct ms for hourly', () => {
  assert.equal(parseIntervalToMs('hourly'), 60 * 60 * 1000);
});

test('parseIntervalToMs returns correct ms for daily', () => {
  assert.equal(parseIntervalToMs('daily'), 24 * 60 * 60 * 1000);
});

test('parseIntervalToMs returns correct ms for weekly', () => {
  assert.equal(parseIntervalToMs('weekly'), 7 * 24 * 60 * 60 * 1000);
});

test('parseIntervalToMs returns correct ms for monthly', () => {
  assert.equal(parseIntervalToMs('monthly'), 30 * 24 * 60 * 60 * 1000);
});

test('parseIntervalToMs returns null for unknown interval', () => {
  assert.equal(parseIntervalToMs('yearly'), null);
  assert.equal(parseIntervalToMs(''), null);
  assert.equal(parseIntervalToMs(undefined), null);
});

// ──────────────────────────────────────────────────────────────
// formatTimeRemaining
// ──────────────────────────────────────────────────────────────

test('formatTimeRemaining returns "now" for zero or negative ms', () => {
  assert.equal(formatTimeRemaining(0), 'now');
  assert.equal(formatTimeRemaining(-1000), 'now');
});

test('formatTimeRemaining formats seconds correctly', () => {
  const result = formatTimeRemaining(45 * 1000); // 45s
  assert.equal(result, '45s remaining');
});

test('formatTimeRemaining formats minutes correctly', () => {
  const result = formatTimeRemaining(5 * 60 * 1000); // 5m
  assert.equal(result, '5m remaining');
});

test('formatTimeRemaining formats hours correctly', () => {
  const result = formatTimeRemaining(3 * 60 * 60 * 1000); // 3h
  assert.equal(result, '3h remaining');
});

test('formatTimeRemaining formats days correctly', () => {
  const result = formatTimeRemaining(2 * 24 * 60 * 60 * 1000); // 2d
  assert.equal(result, '2d remaining');
});

test('formatTimeRemaining combines days and hours', () => {
  const result = formatTimeRemaining((1 * 24 + 6) * 60 * 60 * 1000); // 1d 6h
  assert.equal(result, '1d 6h remaining');
});

test('formatTimeRemaining combines hours and minutes', () => {
  const result = formatTimeRemaining((2 * 60 + 30) * 60 * 1000); // 2h 30m
  assert.equal(result, '2h 30m remaining');
});

// ──────────────────────────────────────────────────────────────
// Constants
// ──────────────────────────────────────────────────────────────

test('MAX_REMINDERS_PER_USER is 25', () => {
  assert.equal(MAX_REMINDERS_PER_USER, 25);
});

test('MAX_SCHEDULES_PER_GUILD is 20', () => {
  assert.equal(MAX_SCHEDULES_PER_GUILD, 20);
});

test('INTERVAL_MS exports all four intervals', () => {
  assert.ok(INTERVAL_MS.hourly);
  assert.ok(INTERVAL_MS.daily);
  assert.ok(INTERVAL_MS.weekly);
  assert.ok(INTERVAL_MS.monthly);
});
