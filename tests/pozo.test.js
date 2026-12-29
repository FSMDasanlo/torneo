const test = require('node:test');
const assert = require('node:assert/strict');
const pozo = require('../js/pozo-logic.js');

const pairs = count => Array.from({ length: count }, (_, i) => ({ id: String(i + 1) }));
const match = (a, b, scoreA = 6, scoreB = 3) => ({ a, b, scoreA, scoreB });

test('doce parejas y seis pistas generan seis partidos sin descansos', () => {
    const round = pozo.firstRound(pairs(12), 6, () => 0.999);
    assert.equal(round.matches.length, 6);
    assert.deepEqual(round.waiting, []);
    assert.deepEqual(round.matches.map(m => [m.a, m.b]), [
        ['1', '2'], ['3', '4'], ['5', '6'], ['7', '8'], ['9', '10'], ['11', '12']
    ]);
});

test('las parejas ganadoras suben y las perdedoras bajan, salvo en los extremos', () => {
    const round = { matches: [match('1', '2'), match('3', '4', 2, 6), match('5', '6')], waiting: [] };
    const next = pozo.nextRound(round);
    assert.deepEqual(next.matches.map(m => [m.a, m.b]), [['1', '4'], ['2', '5'], ['3', '6']]);
    assert.deepEqual(next.waiting, []);
    assert.deepEqual(pozo.ranking(round), ['1', '2', '4', '3', '5', '6']);
});

test('la cola entra en la última pista y recibe a la perdedora', () => {
    const round = { matches: [match('1', '2'), match('3', '4')], waiting: ['5', '6'] };
    const next = pozo.nextRound(round);
    assert.deepEqual(next.matches.map(m => [m.a, m.b]), [['1', '3'], ['2', '5']]);
    assert.deepEqual(next.waiting, ['6', '4']);
    next.matches.forEach(m => { m.scoreA = 6; m.scoreB = 2; });
    const following = pozo.nextRound(next);
    assert.deepEqual(following.waiting, ['4', '5']);
    assert.deepEqual(pozo.ranking(round), ['1', '2', '3', '4', '5', '6']);
    assert.deepEqual(round.waiting, ['5', '6']);
});

test('una pista, número impar y pistas sobrantes se gestionan sin perder parejas', () => {
    const initial = pozo.firstRound(pairs(3), 1, () => 0.999);
    assert.deepEqual(initial.waiting, ['3']);
    initial.matches[0].scoreA = 6;
    initial.matches[0].scoreB = 4;
    const next = pozo.nextRound(initial);
    assert.deepEqual([next.matches[0].a, next.matches[0].b], ['1', '3']);
    assert.deepEqual(next.waiting, ['2']);
    assert.equal(pozo.firstRound(pairs(3), 8).matches.length, 1);
});

test('no se puede avanzar ni clasificar con resultados incompletos, empatados o inválidos', () => {
    for (const scores of [[null, null], [2, 2], [-1, 2], [1.5, 2], [Number.MAX_SAFE_INTEGER + 1, 2]]) {
        const round = { matches: [match('1', '2', ...scores)], waiting: [] };
        assert.equal(pozo.complete(round), false);
        assert.throws(() => pozo.nextRound(round));
        assert.throws(() => pozo.ranking(round));
    }
});

test('se conservan todas las parejas durante varias rondas con y sin descansos', () => {
    for (const count of [2, 3, 5, 12, 13]) {
        for (const courts of [1, 3, 8]) {
            let round = pozo.firstRound(pairs(count), courts);
            for (let i = 0; i < 10; i++) {
                round.matches.forEach((m, j) => { m.scoreA = j % 2 ? 1 : 6; m.scoreB = j % 2 ? 6 : 1; });
                assert.deepEqual(pozo.ranking(round).sort((a, b) => Number(a) - Number(b)), pairs(count).map(p => p.id));
                round = pozo.nextRound(round);
            }
        }
    }
});
