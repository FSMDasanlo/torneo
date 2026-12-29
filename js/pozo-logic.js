(function (root) {
    'use strict';

    function complete(round) {
        return round.matches.length > 0 && round.matches.every(match =>
            Number.isSafeInteger(match.scoreA) && match.scoreA >= 0 &&
            Number.isSafeInteger(match.scoreB) && match.scoreB >= 0 &&
            match.scoreA !== match.scoreB);
    }

    function result(match) {
        if (match.scoreA > match.scoreB) return { winner: match.a, loser: match.b };
        return { winner: match.b, loser: match.a };
    }

    function makeRound(playing, waiting) {
        const matches = [];
        for (let i = 0; i < playing.length; i += 2) {
            matches.push({ a: playing[i], b: playing[i + 1], scoreA: null, scoreB: null });
        }
        return { matches, waiting };
    }

    function firstRound(pairs, courtCount, random = Math.random) {
        if (pairs.length < 2 || !Number.isInteger(courtCount) || courtCount < 1) {
            throw new Error('Se necesitan al menos dos parejas y una pista.');
        }
        const shuffled = pairs.map(pair => pair.id);
        for (let i = shuffled.length - 1; i > 0; i--) {
            const j = Math.floor(random() * (i + 1));
            [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
        }
        const playingCount = Math.min(courtCount, Math.floor(pairs.length / 2)) * 2;
        return makeRound(shuffled.slice(0, playingCount), shuffled.slice(playingCount));
    }

    function nextRound(round) {
        if (!complete(round)) throw new Error('Completa todos los resultados antes de continuar.');
        const results = round.matches.map(result);
        const waiting = [...round.waiting];
        const playing = [];
        if (results.length === 1) {
            playing.push(results[0].winner, waiting.length ? waiting.shift() : results[0].loser);
        } else {
            playing.push(results[0].winner, results[1].winner);
            for (let i = 1; i < results.length - 1; i++) {
                playing.push(results[i - 1].loser, results[i + 1].winner);
            }
            playing.push(results[results.length - 2].loser,
                waiting.length ? waiting.shift() : results[results.length - 1].loser);
        }
        if (round.waiting.length) waiting.push(results[results.length - 1].loser);
        return makeRound(playing, waiting);
    }

    function ranking(round) {
        if (!complete(round)) throw new Error('Completa todos los resultados antes de finalizar.');
        return round.matches.flatMap(match => {
            const { winner, loser } = result(match);
            return [winner, loser];
        }).concat(round.waiting);
    }

    const api = { complete, firstRound, nextRound, ranking };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.PozoLogic = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
