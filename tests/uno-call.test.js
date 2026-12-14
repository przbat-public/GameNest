// UNO call: playing down to one card without calling UNO costs two penalty cards
// and play goes on. It must never end the game or hand the win to another seat.
const test = require('node:test');
const assert = require('node:assert/strict');
const uno = require('../games/uno');
const unoBot = require('../bots/uno');
const { startServer, connect } = require('./helpers/server');

function card(color, value, suffix = 'a') {
  return { color, value, id: `${color}-${value}-${suffix}` };
}

// 3 players on a red 5. Seat 0 holds red 7 + red 8; seats 1 and 2 hold nothing
// playable, so they draw. The draw pile is known.
function threePlayers(options) {
  const s = uno.createState();
  s._options = options || {};
  uno.initGame(s, 3);
  s.hands = [
    [card('red', '7'), card('red', '8')],
    [card('blue', '1'), card('blue', '2'), card('blue', '3')],
    [card('blue', '4'), card('blue', '6'), card('blue', '9')],
  ];
  s.discard = [card('red', '5')];
  s.currentColor = 'red';
  s.currentPlayer = 0;
  s.deck = [card('green', '1'), card('green', '2'), card('green', '3'), card('green', '4'), card('green', '6'), card('green', '9')];
  return s;
}

test('forgetting UNO on the second-to-last card draws 2 and nobody else wins', () => {
  const s = threePlayers();
  assert.equal(uno.handleMove({ cardId: 'red-7-a' }, s, 0), null); // no UNO call
  const handAfterForget = s.hands[0].length;
  const turnAfterForget = s.currentPlayer;
  assert.equal(uno.handleMove({}, s, 1), null);
  assert.equal(uno.handleMove({}, s, 2), null);
  assert.equal(uno.handleMove({ cardId: 'red-8-a' }, s, 0), null);
  assert.equal(s.winner, null, 'forgetting UNO must not hand the win to another seat');
  assert.equal(handAfterForget, 3, 'the player who forgot UNO draws 2 penalty cards');
  assert.equal(turnAfterForget, 1, 'play continues with the next seat');
  assert.equal(s.hands[0].length, 2);
  assert.equal(s.currentPlayer, 1);
});

test('a combined { cardId, uno: true } move plays the card and calls UNO', () => {
  const s = threePlayers();
  assert.equal(uno.handleMove({ cardId: 'red-7-a', uno: true }, s, 0), null);
  assert.deepEqual(s.hands[0].map((c) => c.id), ['red-8-a'], 'the card is played and no penalty is drawn');
  assert.equal(s.unoCalled[0], true);
  assert.equal(s.currentPlayer, 1);
  assert.equal(uno.handleMove({}, s, 1), null);
  assert.equal(uno.handleMove({}, s, 2), null);
  assert.equal(uno.handleMove({ cardId: 'red-8-a' }, s, 0), null);
  assert.equal(s.winner, 0);
});

test('UNO pressed before playing the second-to-last card still counts', () => {
  const s = threePlayers();
  assert.equal(uno.handleMove({ uno: true }, s, 0), null);
  assert.equal(s.currentPlayer, 0, 'calling UNO does not end the turn');
  assert.equal(uno.handleMove({ cardId: 'red-7-a' }, s, 0), null);
  assert.equal(uno.handleMove({}, s, 1), null);
  assert.equal(uno.handleMove({}, s, 2), null);
  assert.equal(uno.handleMove({ cardId: 'red-8-a' }, s, 0), null);
  assert.equal(s.winner, 0, 'the player who called UNO wins with the last card');
});

test('an UNO call does not carry over after drawing back up to two cards', () => {
  const s = threePlayers();
  s.hands[0] = [card('yellow', '2')];
  s.unoCalled[0] = true;
  s.deck.push(card('red', '9'));
  assert.equal(uno.handleMove({}, s, 0), null); // nothing playable: draws red 9
  assert.equal(uno.handleMove({}, s, 1), null);
  assert.equal(uno.handleMove({}, s, 2), null);
  assert.equal(uno.handleMove({ cardId: 'red-9-a' }, s, 0), null); // down to one card, no new call
  assert.equal(s.hands[0].length, 3, 'a new UNO call is needed');
  assert.equal(s.winner, null);
});

test('unoSevenZero: a two-card hand received by a 7 swap carries no UNO call', () => {
  const s = threePlayers({ unoSevenZero: true });
  s.hands[0] = [card('red', '7'), card('red', '4'), card('green', '9')];
  s.hands[1] = [card('yellow', '2')];
  assert.equal(uno.handleMove({ cardId: 'red-7-a', swapWith: 1 }, s, 0), null);
  assert.deepEqual(s.hands[1].map((c) => c.id), ['red-4-a', 'green-9-a']);
  assert.equal(s.currentPlayer, 1);
  assert.equal(uno.handleMove({ cardId: 'red-4-a' }, s, 1), null); // down to one card, no call
  assert.equal(s.hands[1].length, 3, 'seat 1 never called UNO for this hand');
  assert.equal(s.winner, null);
});

test('uno bot calls UNO with the play that leaves it one card', () => {
  const s = threePlayers({ difficulty: 'hard' });
  const move = unoBot.createBot(0).getMove(s);
  assert.ok(move.cardId === 'red-7-a' || move.cardId === 'red-8-a', 'bot plays a card');
  assert.equal(move.uno, true);
});

test('uno bots finishing a 3-seat game never draw an UNO penalty', () => {
  for (let game = 0; game < 10; game++) {
    const s = uno.createState();
    s._options = {};
    uno.initGame(s, 3);
    const bots = [0, 1, 2].map((i) => unoBot.createBot(i));
    for (let step = 0; step < 3000 && s.winner === null; step++) {
      const actor = uno.getCurrentActor(s);
      const before = s.hands[actor].length;
      const move = bots[actor].getMove(s);
      assert.equal(uno.handleMove(move, s, actor), null, 'bot move ' + JSON.stringify(move));
      if (move.cardId && before === 2) {
        assert.equal(s.hands[actor].length, 1, 'bot was penalised for UNO: ' + JSON.stringify(move));
      }
    }
    assert.notEqual(s.winner, null, 'game finishes');
  }
});

// Over the real protocol: 3 human seats play simple legal moves. The first player to
// play down to one card forgets UNO; the next one sends { cardId, uno: true }.
test('protocol: forgotten UNO draws 2, combined { cardId, uno: true } is one move', async () => {
  const srv = await startServer();
  const clients = [];
  try {
    const host = await connect(srv);
    clients.push(host);
    host.send('create_room', { game: 'uno', lang: 'en' });
    const created = await host.waitFor('room_created');
    host.index = created.playerIndex;
    for (let i = 0; i < 2; i++) {
      const c = await connect(srv);
      clients.push(c);
      c.send('join_room', { roomId: created.roomId });
      c.index = (await c.waitFor('room_joined')).playerIndex;
    }
    const allReady = host.waitFor('room_update', { where: (m) => m.players.length === 3 && m.players.every((p) => p.ready) });
    for (const c of clients) c.send('player_ready');
    await allReady;
    const started = clients.map((c) => c.waitFor('game_started'));
    host.send('start_game');
    let views = await Promise.all(started);

    let forgot = false;
    let called = false;
    for (let step = 0; step < 1000 && !called; step++) {
      const t = views.findIndex((m) => m.yourTurn);
      assert.ok(t >= 0, 'somebody is on turn (winner: ' + views[0].state.winner + ')');
      const me = clients[t].index;
      const st = views[t].state;
      const hand = st.hands[me];
      const top = st.discard[0];
      let move = {};
      let check = null;
      if (st.pendingChallenge) {
        move = { challengeResponse: 'accept' };
      } else if (!st.drawStack) {
        const c = hand.find((x) => x.color === 'wild' || x.value === top.value || x.color === st.currentColor);
        if (c) {
          move = { cardId: c.id };
          if (c.color === 'wild') move.chosenColor = 'red';
          if (hand.length === 2) {
            if (forgot) move.uno = true;
            check = forgot ? 'called' : 'forgot';
          }
        }
      }
      const next = clients.map((c) => c.waitFor('game_state'));
      clients[t].send('game_move', move);
      views = await Promise.all(next).catch((e) => {
        throw new Error(e.message + ' after ' + JSON.stringify(move) + ' ' + JSON.stringify(clients[t].last.error || null));
      });
      const after = views[t].state;
      if (check === 'forgot') {
        forgot = true;
        assert.equal(after.winner, null, 'forgetting UNO does not end the game');
        assert.equal(after.hands[me].length, 3, 'forgetting UNO draws 2 penalty cards');
      } else if (check === 'called') {
        called = true;
        assert.equal(after.winner, null);
        assert.equal(after.hands[me].length, 1, '{ cardId, uno: true } plays the card with no penalty');
        assert.equal(after.unoCalled[me], true);
      }
    }
    assert.ok(forgot && called, 'both UNO cases were reached');
  } finally {
    await Promise.all(clients.map((c) => c.close()));
    await srv.stop();
  }
});
