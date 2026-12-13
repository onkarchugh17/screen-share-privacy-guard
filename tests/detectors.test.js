'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const SSPG = require('../src/shared/defaults.js');
require('../src/shared/detectors.js');

const { detectors, DEFAULT_SETTINGS } = SSPG;

test('domain normalization and matching', () => {
  assert.equal(detectors.normalizeHostname('https://www.Mail.Google.com/mail/u/0/'), 'mail.google.com');
  assert.equal(detectors.normalizeHostname('sub.notion.so:443/page'), 'sub.notion.so');
  assert.equal(detectors.isSensitiveDomain('https://mail.google.com/mail/u/0/#inbox', DEFAULT_SETTINGS), true);
  assert.equal(detectors.isSensitiveDomain('https://docs.python.org/3/', DEFAULT_SETTINGS), false);

  const customCfg = {
    ...DEFAULT_SETTINGS,
    whitelistedDomains: ['localhost', 'docs.google.com'],
    alwaysProtectDomains: ['internal.acme.com']
  };
  assert.equal(detectors.isWhitelistedDomain('http://localhost:3000/dashboard', customCfg), true);
  assert.equal(detectors.isSensitiveDomain('https://app.internal.acme.com/users', customCfg), true);
});

test('detects emails, phones, UPI, cards, and secrets without false positives', () => {
  const sample = [
    'Contact: rahul.sharma@company.co.in',
    'Phone: +91 9876543210',
    'Alt: 98765 43210',
    'US: +1 (555) 234-5678',
    'UPI: rahul@okicici',
    'Token: sk-proj-abcdefghijklmnopqrstuvwxyz1234',
    'GH: ghp_1234567890abcdefghij1234567890',
    'ENV: OPENAI_API_KEY=super_secret_value_999',
    'Date: 2026-12-13'
  ].join(' | ');

  const matches = detectors.findSensitiveMatches(sample, DEFAULT_SETTINGS);
  const extracted = matches.map((m) => ({
    cat: m.category,
    val: sample.slice(m.start, m.end)
  }));

  assert.ok(extracted.some((e) => e.cat === 'email' && e.val === 'rahul.sharma@company.co.in'));
  assert.ok(extracted.some((e) => e.cat === 'phone' && e.val === '+91 9876543210'));
  assert.ok(extracted.some((e) => e.cat === 'phone' && e.val === '98765 43210'));
  assert.ok(extracted.some((e) => e.cat === 'phone' && e.val === '+1 (555) 234-5678'));
  assert.ok(extracted.some((e) => e.cat === 'upi' && e.val === 'rahul@okicici'));
  assert.ok(extracted.some((e) => e.cat === 'secret' && e.val.startsWith('sk-proj-')));
  assert.ok(extracted.some((e) => e.cat === 'secret' && e.val.startsWith('ghp_')));
  assert.ok(extracted.some((e) => e.cat === 'secret' && e.val === 'super_secret_value_999'));
  assert.ok(!extracted.some((e) => e.val === '2026-12-13'));
});

test('Luhn validation accepts valid card and rejects arbitrary 16-digit numbers', () => {
  assert.equal(detectors.luhnCheck('4111111111111111'), true);
  assert.equal(detectors.luhnCheck('4111111111111112'), false);

  const text = 'Card 4111 1111 1111 1111 and order 1234 5678 9012 3456';
  const matches = detectors.findSensitiveMatches(text, DEFAULT_SETTINGS);
  assert.equal(matches.length, 1);
  assert.equal(text.slice(matches[0].start, matches[0].end).trim(), '4111 1111 1111 1111');
});

test('optional IPv4, currency, and custom keyword toggles work', () => {
  const text = 'Server 192.168.1.45 balance ₹45,200.50 for Project Falcon';
  const offMatches = detectors.findSensitiveMatches(text, {
    ...DEFAULT_SETTINGS,
    blurIpAddresses: false,
    blurCurrency: false
  });
  assert.equal(offMatches.length, 0);

  const onMatches = detectors.findSensitiveMatches(text, {
    ...DEFAULT_SETTINGS,
    blurIpAddresses: true,
    blurCurrency: true,
    customKeywords: ['Project Falcon']
  });
  const vals = onMatches.map((m) => text.slice(m.start, m.end));
  assert.deepEqual(vals, ['192.168.1.45', '₹45,200.50', 'Project Falcon']);
});

test('custom regex patterns, overlapping keywords, and validation work', () => {
  assert.equal(detectors.validateKeywordEntry('A').valid, false);
  assert.equal(detectors.validateKeywordEntry('/[unclosed/').valid, false);
  assert.equal(detectors.validateKeywordEntry('/EMP-\\d{4}/i').valid, true);
  assert.equal(detectors.validateKeywordEntry('Acme Corp').valid, true);

  const text = 'Employee emp-4092 at Acme Corp with invoice INV-98AB1';
  const matches = detectors.findSensitiveMatches(text, {
    ...DEFAULT_SETTINGS,
    customKeywords: ['Acme', 'Acme Corp', '/EMP-\\d{4}/i', '/INV-[A-Z0-9]{5}/', '/[broken/']
  });
  const vals = matches.map((m) => text.slice(m.start, m.end));
  assert.deepEqual(vals, ['emp-4092', 'Acme Corp', 'INV-98AB1']);
});
