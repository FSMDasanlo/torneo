const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function createUi() {
    const elements = { pozoContent: {}, pozoMessage: {} };
    const context = vm.createContext({
        firebase: { initializeApp() {}, firestore: () => ({}), storage: () => ({}) },
        document: { getElementById: id => elements[id] },
        window: { location: { search: '' }, addEventListener() {} },
        URLSearchParams,
        console
    });
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'pozo.js'), 'utf8'), context);
    const classes = new Set();
    const button = {
        classList: {
            toggle(name, enabled) {
                if (enabled) classes.add(name);
                else classes.delete(name);
            }
        }
    };
    const notice = {};
    const form = {
        elements: { scoreA: { value: '' }, scoreB: { value: '' } },
        querySelector: selector => selector === 'button' ? button : notice
    };
    return {
        form, button, notice, classes,
        drafts: vm.runInContext('scoreDrafts', context),
        pending: vm.runInContext('pendingScores', context),
        update: (match, key = 'match') => context.updateScoreFormState(form, match, key)
    };
}

test('avisa y bloquea guardar solo cuando ambos resultados son iguales', () => {
    const ui = createUi();
    const match = { scoreA: null, scoreB: null };
    ui.update(match);
    assert.equal(ui.notice.hidden, true);
    assert.equal(ui.button.disabled, false);
    ui.form.elements.scoreA.value = '0';
    ui.update(match);
    assert.equal(ui.notice.hidden, true);
    ui.form.elements.scoreB.value = '0';
    ui.update(match);
    assert.equal(ui.notice.hidden, false);
    assert.equal(ui.button.disabled, true);
    ui.form.elements.scoreB.value = '1';
    ui.update(match);
    assert.equal(ui.notice.hidden, true);
    assert.equal(ui.button.disabled, false);
});

test('distingue el resultado guardado, modificado y pendiente de confirmación', () => {
    const ui = createUi();
    const match = { scoreA: 6, scoreB: 3 };
    ui.form.elements.scoreA.value = '6';
    ui.form.elements.scoreB.value = '3';
    ui.update(match);
    assert.equal(ui.classes.has('pozo-result-saved'), true);
    assert.equal(ui.button.textContent, '✓ Resultado guardado');
    assert.equal(ui.button.disabled, false);
    ui.drafts.set('match', { scoreA: '7', scoreB: '3' });
    ui.form.elements.scoreA.value = '7';
    ui.update(match);
    assert.equal(ui.classes.has('pozo-result-saved'), false);
    assert.equal(ui.button.textContent, 'Guardar resultado');
    ui.pending.add('match');
    ui.update(match);
    assert.equal(ui.button.textContent, 'Guardando...');
    assert.equal(ui.button.disabled, true);
    ui.pending.delete('match');
    ui.update(match);
    assert.equal(ui.button.textContent, 'Guardar resultado');
    assert.equal(ui.button.disabled, false);
});
