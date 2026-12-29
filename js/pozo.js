/* global firebase, PozoLogic, initializeGallery, renderGallery */
'use strict';

firebase.initializeApp({
    apiKey: 'AIzaSyBKYu9icthWhs5kEp0NFHxxcCGBwknAhVA',
    authDomain: 'torneospadel.firebaseapp.com',
    projectId: 'torneospadel',
    storageBucket: 'torneospadel.firebasestorage.app',
    messagingSenderId: '962820410331',
    appId: '1:962820410331:web:a4e658fda5afee8d6cf5fe'
});

const db = firebase.firestore();
const storage = typeof firebase.storage === 'function' ? firebase.storage() : null;
const tournamentId = new URLSearchParams(window.location.search).get('id');
const currentTournamentId = tournamentId;
const content = document.getElementById('pozoContent');
const message = document.getElementById('pozoMessage');
let tournamentRef;
let currentPozo;
let busy = false;
let renderedGallery;
const scoreDrafts = new Map();
const pendingScores = new Set();

function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, char => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[char]);
}

function showError(text) {
    message.className = 'pozo-error';
    message.textContent = text;
}

function clearError() {
    message.className = '';
    message.textContent = '';
}

function showConfirm({ message: confirmation }) {
    return Promise.resolve(window.confirm(confirmation));
}

function pairName(pozo, id) {
    const pair = pozo.pairs.find(item => item.id === id);
    return pair ? pair.players.join(' - ') : 'Pareja desconocida';
}

async function updatePozo(change) {
    if (busy) {
        showError('Espera a que termine el guardado anterior.');
        return false;
    }
    busy = true;
    clearError();
    try {
        await db.runTransaction(async transaction => {
            const snapshot = await transaction.get(tournamentRef);
            if (!snapshot.exists || snapshot.data().type !== 'pozo' || !snapshot.data().pozo) {
                throw new Error('El torneo ya no existe o no es un pozo.');
            }
            const pozo = snapshot.data().pozo;
            change(pozo);
            transaction.update(tournamentRef, { pozo });
        });
        return true;
    } catch (error) {
        console.error('Error al guardar el pozo:', error);
        showError(error.message || 'No se pudieron guardar los cambios.');
        return false;
    } finally {
        busy = false;
    }
}

function assertSetup(pozo) {
    if (pozo.finished || pozo.rounds.length) throw new Error('El torneo ya ha comenzado.');
}

function assertCurrentRound(pozo, expectedRound) {
    if (pozo.finished || pozo.rounds.length !== expectedRound) {
        throw new Error('La ronda ha cambiado. Revisa los datos actualizados.');
    }
    return pozo.rounds[expectedRound - 1];
}

function setupHtml(pozo) {
    const pairs = pozo.pairs.map(pair =>
        `<li>${escapeHtml(pair.players.join(' - '))} <button type="button" class="btn-icon btn-delete" data-remove="${escapeHtml(pair.id)}" aria-label="Eliminar pareja">Eliminar</button></li>`
    ).join('');
    const full = pozo.pairs.length >= pozo.pairLimit;
    return `
        <section class="card">
            <h2>Parejas (${pozo.pairs.length}/${pozo.pairLimit})</h2>
            <p>${pozo.courtCount} pista(s) disponibles. Las parejas son fijas durante el torneo.</p>
            <form id="pairForm" class="pozo-form">
                <label>Jugador 1<input name="player1" maxlength="100" required ${full ? 'disabled' : ''}></label>
                <label>Jugador 2<input name="player2" maxlength="100" required ${full ? 'disabled' : ''}></label>
                <button class="btn-primary" ${full ? 'disabled' : ''}>Añadir pareja</button>
            </form>
            <ol class="pozo-list">${pairs}</ol>
            <button id="startPozo" class="btn-primary" ${pozo.pairs.length !== pozo.pairLimit ? 'disabled' : ''}>Sortear y comenzar</button>
            <p class="pozo-help">Inscritas todas las parejas, se sortea la primera ronda. No se podrán cambiar las parejas una vez comenzado.</p>
        </section>`;
}

function scoreKey(roundIndex, court, match) {
    return `${roundIndex}:${court}:${match.a}:${match.b}`;
}

function updateScoreFormState(form, match, key) {
    const scoreA = form.elements.scoreA.value;
    const scoreB = form.elements.scoreB.value;
    const isTie = scoreA !== '' && scoreB !== '' &&
        Number.isSafeInteger(Number(scoreA)) && Number.isSafeInteger(Number(scoreB)) &&
        Number(scoreA) === Number(scoreB);
    const pending = pendingScores.has(key);
    const saved = match.scoreA !== null && match.scoreB !== null &&
        !scoreDrafts.has(key) && !pending;
    const button = form.querySelector('button');
    form.querySelector('.pozo-tie-message').hidden = !isTie;
    button.disabled = isTie || pending;
    button.classList.toggle('pozo-result-saved', saved);
    button.textContent = pending ? 'Guardando...' : saved ? '✓ Resultado guardado' : 'Guardar resultado';
}

function updateRoundButtons() {
    const next = document.getElementById('nextRound');
    const finish = document.getElementById('finishPozo');
    if (next && finish) {
        const disabled = scoreDrafts.size > 0 || !PozoLogic.complete(currentPozo.rounds[currentPozo.rounds.length - 1]);
        next.disabled = disabled;
        finish.disabled = disabled;
    }
}

function roundHtml(pozo, round, index, active) {
    const matches = round.matches.map((match, court) => {
        const a = escapeHtml(pairName(pozo, match.a));
        const b = escapeHtml(pairName(pozo, match.b));
        if (!active) {
            return `<div class="pozo-court"><h3>Pista ${court + 1}</h3>
                <p>${a}: ${match.scoreA === null ? '—' : match.scoreA}<br>${b}: ${match.scoreB === null ? '—' : match.scoreB}</p></div>`;
        }
        const key = scoreKey(index, court, match);
        const draft = scoreDrafts.get(key);
        const scoreA = draft ? draft.scoreA : match.scoreA === null ? '' : match.scoreA;
        const scoreB = draft ? draft.scoreB : match.scoreB === null ? '' : match.scoreB;
        const tieMessageId = `tie-${index}-${court}`;
        return `<form class="pozo-court scoreForm" data-court="${court}">
            <h3>Pista ${court + 1}</h3>
            <label class="pozo-score"><span>${a}</span><input aria-label="Juegos de ${a}" aria-describedby="${tieMessageId}" name="scoreA" type="number" min="0" step="1" required value="${escapeHtml(scoreA)}"></label>
            <label class="pozo-score"><span>${b}</span><input aria-label="Juegos de ${b}" aria-describedby="${tieMessageId}" name="scoreB" type="number" min="0" step="1" required value="${escapeHtml(scoreB)}"></label>
            <p id="${tieMessageId}" class="pozo-tie-message" role="status" hidden>No puede haber empate: una de las dos parejas debe ganar.</p>
            <button class="btn-secondary">Guardar resultado</button>
        </form>`;
    }).join('');
    const waiting = round.waiting.length
        ? `<p><strong>Cola de descanso:</strong> ${round.waiting.map(id => escapeHtml(pairName(pozo, id))).join(' → ')}</p>`
        : '<p>Ninguna pareja descansa.</p>';
    return `<section class="card"><h2>Ronda ${index + 1}${active ? ' · En juego' : ''}</h2>
        <div class="pozo-courts">${matches}</div>${waiting}</section>`;
}

function render(pozo) {
    currentPozo = pozo;
    if (!pozo.rounds.length) {
        content.innerHTML = setupHtml(pozo);
        document.getElementById('pairForm').addEventListener('submit', event => {
            event.preventDefault();
            const form = event.currentTarget;
            const player1 = form.elements.player1.value.trim();
            const player2 = form.elements.player2.value.trim();
            if (!player1 || !player2) {
                showError('Introduce los nombres de ambos jugadores.');
                return;
            }
            const id = db.collection('tournaments').doc().id;
            updatePozo(data => {
                assertSetup(data);
                if (data.pairs.length >= data.pairLimit) throw new Error('Ya se han inscrito todas las parejas.');
                data.pairs.push({ id, players: [player1, player2] });
            });
        });
        content.querySelectorAll('[data-remove]').forEach(button => button.addEventListener('click', () => {
            updatePozo(data => {
                assertSetup(data);
                const index = data.pairs.findIndex(pair => pair.id === button.dataset.remove);
                if (index < 0) throw new Error('La pareja ya no está inscrita.');
                data.pairs.splice(index, 1);
            });
        }));
        document.getElementById('startPozo').addEventListener('click', () => {
            updatePozo(data => {
                assertSetup(data);
                if (data.pairs.length !== data.pairLimit) throw new Error('Inscriba todas las parejas antes de comenzar.');
                data.rounds.push(PozoLogic.firstRound(data.pairs, data.courtCount));
            });
        });
        return;
    }

    const last = pozo.rounds.length - 1;
    const currentRound = pozo.rounds[last];
    const activeKeys = new Set(currentRound.matches.map((match, court) => scoreKey(last, court, match)));
    for (const [key, draft] of scoreDrafts) {
        if (!activeKeys.has(key) || pozo.finished) {
            scoreDrafts.delete(key);
            showError('La ronda ha cambiado; revisa los resultados sin guardar.');
        } else {
            const court = Number(key.split(':')[1]);
            const match = currentRound.matches[court];
            if (!pendingScores.has(key) && draft.scoreA !== '' && draft.scoreB !== '' &&
                Number(draft.scoreA) === match.scoreA && Number(draft.scoreB) === match.scoreB) {
                scoreDrafts.delete(key);
            }
        }
    }
    let html = `<section class="card"><h2>Cómo funciona</h2>
        <p>La pareja ganadora sube y la perdedora baja. La ganadora de la pista 1 permanece en ella; si nadie espera, la perdedora de la última también permanece en su pista.</p>
        <p>Si hay parejas esperando, entra la primera de la cola en la última pista y descansa la perdedora de esa pista. Se necesita un ganador en cada partido.</p>
        <p>Al finalizar el torneo, la pareja que gane el partido de la pista 1 en la última ronda será la ganadora del torneo.</p>
        <p class="pozo-help">Pistas disponibles: ${pozo.courtCount}; pistas utilizadas: ${currentRound.matches.length}. Los resultados de las rondas anteriores no se pueden modificar.</p></section>`;
    if (pozo.finished) {
        const positions = PozoLogic.ranking(currentRound).map(id => `<li>${escapeHtml(pairName(pozo, id))}</li>`).join('');
        html += `<section class="card"><h2>Clasificación final</h2><p>Orden por pista y resultado de la última ronda; después, parejas en descanso por orden de cola.</p><ol class="pozo-list">${positions}</ol></section>`;
    }
    html += roundHtml(pozo, currentRound, last, !pozo.finished);
    if (!pozo.finished) {
        const disabled = PozoLogic.complete(currentRound) && scoreDrafts.size === 0 ? '' : 'disabled';
        html += `<section class="card"><div class="pozo-actions">
            <button id="nextRound" class="btn-primary" ${disabled}>Generar siguiente ronda</button>
            <button id="finishPozo" class="btn-secondary" ${disabled}>Finalizar torneo</button>
            </div><p class="pozo-help">Guarda todos los resultados antes de generar la siguiente ronda o finalizar. Resuelve los empates en pista.</p></section>`;
    }
    for (let i = last - 1; i >= 0; i--) html += roundHtml(pozo, pozo.rounds[i], i, false);
    content.innerHTML = html;

    content.querySelectorAll('.scoreForm').forEach(form => {
        const court = Number(form.dataset.court);
        const match = currentRound.matches[court];
        const key = scoreKey(last, court, match);
        updateScoreFormState(form, match, key);
        form.addEventListener('input', () => {
            const draft = { scoreA: form.elements.scoreA.value, scoreB: form.elements.scoreB.value };
            const savedA = match.scoreA === null ? '' : String(match.scoreA);
            const savedB = match.scoreB === null ? '' : String(match.scoreB);
            if (draft.scoreA === savedA && draft.scoreB === savedB) scoreDrafts.delete(key);
            else scoreDrafts.set(key, draft);
            updateScoreFormState(form, match, key);
            updateRoundButtons();
        });
        form.addEventListener('submit', async event => {
            event.preventDefault();
            const scoreA = form.elements.scoreA.value;
            const scoreB = form.elements.scoreB.value;
            const a = Number(scoreA);
            const b = Number(scoreB);
            if (scoreA === '' || scoreB === '' || !Number.isSafeInteger(a) || !Number.isSafeInteger(b) || a < 0 || b < 0 || a === b) {
                showError('Introduce juegos enteros no negativos y resuelve el empate en pista.');
                return;
            }
            if (busy) {
                showError('Espera a que termine el guardado anterior.');
                return;
            }
            pendingScores.add(key);
            updateScoreFormState(form, match, key);
            const saved = await updatePozo(data => {
                const round = assertCurrentRound(data, last + 1);
                const currentMatch = round.matches[court];
                if (!currentMatch || currentMatch.a !== match.a || currentMatch.b !== match.b) throw new Error('El partido ha cambiado.');
                currentMatch.scoreA = a;
                currentMatch.scoreB = b;
            });
            if (saved) {
                pendingScores.delete(key);
                render(currentPozo);
            } else {
                render(currentPozo);
                pendingScores.delete(key);
                const activeForm = content.querySelector(`.scoreForm[data-court="${court}"]`);
                const activeRound = currentPozo.rounds[currentPozo.rounds.length - 1];
                if (activeForm && activeRound && activeRound.matches[court] &&
                    scoreKey(currentPozo.rounds.length - 1, court, activeRound.matches[court]) === key) {
                    updateScoreFormState(activeForm, activeRound.matches[court], key);
                }
            }
        });
    });
    if (!pozo.finished) {
        document.getElementById('nextRound').addEventListener('click', () => updatePozo(data => {
            const round = assertCurrentRound(data, last + 1);
            data.rounds.push(PozoLogic.nextRound(round));
        }));
        document.getElementById('finishPozo').addEventListener('click', () => {
            if (!window.confirm('¿Finalizar el torneo con la clasificación de esta ronda?')) return;
            updatePozo(data => {
                const round = assertCurrentRound(data, last + 1);
                PozoLogic.ranking(round);
                data.finished = true;
            });
        });
    }
}

window.addEventListener('beforeunload', event => {
    if (scoreDrafts.size) {
        event.preventDefault();
        event.returnValue = '';
    }
});

if (!tournamentId) {
    content.innerHTML = '';
    showError('No se ha especificado un torneo.');
} else {
    tournamentRef = db.collection('tournaments').doc(tournamentId);
    initializeGallery();
    tournamentRef.onSnapshot(snapshot => {
        if (!snapshot.exists || snapshot.data().type !== 'pozo' || !snapshot.data().pozo) {
            content.innerHTML = '';
            document.getElementById('pozoGallery').hidden = true;
            showError('No se ha encontrado este torneo de Pozo.');
            return;
        }
        document.getElementById('tournamentTitle').textContent = snapshot.data().name || 'Torneo Pozo';
        render(snapshot.data().pozo);
        document.getElementById('pozoGallery').hidden = false;
        const gallery = snapshot.data().gallery || [];
        const galleryState = JSON.stringify(gallery);
        if (galleryState !== renderedGallery) {
            renderGallery(gallery);
            renderedGallery = galleryState;
        }
    }, error => {
        console.error('Error al cargar el pozo:', error);
        content.innerHTML = '';
        document.getElementById('pozoGallery').hidden = true;
        showError('No se pudo cargar el torneo. Comprueba la conexión e inténtalo de nuevo.');
    });
}
