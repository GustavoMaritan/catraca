import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { formatLocal, isoOffset, parseLocal, toInputValue } from '../src/dates';
import { available } from '../src/events/seats';
import { validateEvent } from '../src/events/service';
import { centsToInput, formatBRL, parseReais } from '../src/money';

describe('dinheiro', () => {
  test('parseReais', () => {
    assert.equal(parseReais('100'), 10000);
    assert.equal(parseReais('100,5'), 10050);
    assert.equal(parseReais('100.50'), 10050);
    assert.equal(parseReais(' 0,01 '), 1);
    assert.equal(parseReais('0'), 0);
    for (const bad of ['', '-1', 'abc', '1,234', '1.000,00', '10,']) assert.equal(parseReais(bad), null, bad);
  });

  test('formatBRL e centsToInput', () => {
    assert.equal(formatBRL(35000), 'R$ 350,00');
    assert.equal(formatBRL(0), 'R$ 0,00');
    assert.equal(formatBRL(123456789), 'R$ 1.234.567,89');
    assert.equal(centsToInput(10050), '100,50');
  });
});

describe('datas em -03:00', () => {
  test('parseLocal interpreta como horário de Brasília', () => {
    const d = parseLocal('2026-12-05T21:00')!;
    assert.equal(d.toISOString(), '2026-12-06T00:00:00.000Z');
    assert.equal(isoOffset(d), '2026-12-05T21:00:00-03:00');
    assert.equal(toInputValue(d), '2026-12-05T21:00');
    assert.equal(formatLocal(d), '05/12/2026 21:00');
  });

  test('parseLocal rejeita formatos e datas inexistentes', () => {
    for (const bad of ['', '2026-02-31T10:00', '05/12/2026 21:00', '2026-12-05', 'abc']) {
      assert.equal(parseLocal(bad), null, bad);
    }
  });
});

describe('regras de evento', () => {
  const now = new Date('2026-12-01T12:00:00-03:00');
  const ok = { name: 'Show', venue: 'Porão', startsAt: '2026-12-20T20:00', capacity: '2', price: '100' };

  test('evento válido', () => {
    const v = validateEvent(ok, now);
    assert.ok(v.ok);
    if (v.ok) assert.equal(v.values.priceCents, 10000);
  });

  test('R01: campos inválidos e data no passado', () => {
    const cases = [
      { capacity: '0' },
      { capacity: '1.5' },
      { capacity: '-3' },
      { price: '0' },
      { price: '-1' },
      { name: '' },
      { venue: '  ' },
      { startsAt: '2026-11-30T20:00' },
      { startsAt: '2026-12-01T12:00' },
    ];
    for (const c of cases) assert.equal(validateEvent({ ...ok, ...c }, now).ok, false, JSON.stringify(c));
  });

  test('campo repetido vale o último valor', () => {
    assert.equal(validateEvent({ ...ok, price: ['100', '0'] }, now).ok, false);
    assert.equal(validateEvent({ ...ok, name: ['Show', ''] }, now).ok, false);
    assert.equal(validateEvent({ ...ok, capacity: ['0', '3'] }, now).ok, true);
  });

  test('R05: disponíveis', () => {
    assert.equal(available({ capacity: 3, status: 'published' }, 2), 1);
    assert.equal(available({ capacity: 3, status: 'draft' }, 0), 3);
  });

  test('available is zero for cancelled', () => {
    assert.equal(available({ capacity: 5, status: 'cancelled' }, 0), 0);
  });
});
