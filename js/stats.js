/* Leaderboard and per-player numbers, worked out from the game history.
 * DOM-free. Only finished games count. A player is their name, ignoring case
 * and outer spaces; a bot is also its difficulty. */

/* Rounds a player needs before a title based on a rate means anything. */
const MIN_ROUNDS = 10;

function blank(bot) {
  return {
    name: '', bot, games: 0, wins: 0, points: 0, best: null, worst: null,
    rounds: 0, hits: 0, zeroBids: 0, zeroHits: 0, bids: 0, tricks: 0, bonus: 0,
    bestRound: null, worstRound: null, streak: 0, run: 0, beatenBy: new Map()
  };
}

const max = (a, b) => (a === null || b > a ? b : a);
const min = (a, b) => (a === null || b < a ? b : a);

export function playerStats(games, { mode = 'all', includeBots = true } = {}) {
  const people = new Map();

  for (const game of games) {
    if (!game.completed || (mode !== 'all' && game.mode !== mode)) continue;
    const top = Math.max(...game.totals);
    const seats = game.players.map((player, p) => {
      const bot = player.isHuman === false ? player.tier : null;
      if (bot && !includeBots) return null;
      const name = player.name.trim();
      const key = `${bot || ''}:${name.toLowerCase()}`;
      if (!people.has(key)) people.set(key, blank(bot));
      const person = people.get(key);
      person.name = name;
      return { key, person, total: game.totals[p] };
    });

    seats.forEach((seat, p) => {
      if (!seat) return;
      const { person, total } = seat;
      person.games += 1;
      if (total === top) person.wins += 1;
      person.points += total;
      person.best = max(person.best, total);
      person.worst = min(person.worst, total);
      for (const other of seats) {
        if (other && other.total > total) {
          person.beatenBy.set(other.key, (person.beatenBy.get(other.key) || 0) + 1);
        }
      }

      person.run = 0;
      for (const row of game.rounds) {
        const cell = row[p];
        if (!cell) continue;
        const hit = cell.bid === cell.won;
        person.rounds += 1;
        person.bids += cell.bid;
        person.tricks += cell.won;
        if (cell.bid === 0) {
          person.zeroBids += 1;
          if (hit) person.zeroHits += 1;
        }
        if (hit) person.hits += 1;
        person.run = hit ? person.run + 1 : 0;
        person.streak = Math.max(person.streak, person.run);
        /* The same rule as roundScore: a miss forfeits an earned bonus, never
         * a penalty. */
        if (hit || cell.bonus < 0 || !game.options.bonusOnlyIfHit) person.bonus += cell.bonus;
        person.bestRound = max(person.bestRound, cell.score);
        person.worstRound = min(person.worstRound, cell.score);
      }
    });
  }

  const per = (n, d) => (d ? n / d : 0);
  return [...people.values()].map(({ points, run, beatenBy, ...p }) => {
    /* Nemesis: beaten by them at least twice, more than by anyone else. */
    const [rival] = [...beatenBy].sort((a, b) => b[1] - a[1]);
    return {
      ...p,
      winRate: per(p.wins, p.games),
      average: per(points, p.games),
      perRound: per(points, p.rounds),
      accuracy: per(p.hits, p.rounds),
      averageBid: per(p.bids, p.rounds),
      /* Positive: asks for more tricks than they get. */
      optimism: per(p.bids - p.tricks, p.rounds),
      nemesis: rival && rival[1] >= 2 ? people.get(rival[0]).name : null
    };
  }).sort((a, b) => b.wins - a.wins || b.winRate - a.winRate || b.perRound - a.perRound);
}

/* `value` returns null for a player who is not in the running. */
const seasoned = (p, v) => (p.rounds >= MIN_ROUNDS ? v : null);
const TITLES = [
  { id: 'sharpshooter', icon: '🎯', title: 'Sharpshooter', about: 'best bid accuracy',
    value: (p) => seasoned(p, p.accuracy), show: (v) => `${Math.round(v * 100)}%` },
  { id: 'zero', icon: '🫥', title: 'Ghost Ship', about: 'most zero bids pulled off',
    value: (p) => p.zeroHits || null, show: (v) => `${v}` },
  { id: 'treasure', icon: '💰', title: 'Treasure Hoarder', about: 'most bonus points',
    value: (p) => (p.bonus > 0 ? p.bonus : null), show: (v) => `+${v}` },
  { id: 'haul', icon: '💥', title: 'Broadside', about: 'biggest single round',
    value: (p) => (p.bestRound > 0 ? p.bestRound : null), show: (v) => `+${v}` },
  { id: 'plank', icon: '🦈', title: 'Walked the Plank', about: 'worst single round',
    value: (p) => (p.worstRound < 0 ? -p.worstRound : null), show: (v) => `−${v}` },
  { id: 'streak', icon: '🔥', title: 'Hot Streak', about: 'most bids hit in a row',
    value: (p) => (p.streak > 1 ? p.streak : null), show: (v) => `${v}` },
  { id: 'optimist', icon: '🦜', title: 'All Talk', about: 'overbids the most',
    value: (p) => seasoned(p, p.optimism > 0 ? p.optimism : null),
    show: (v) => `+${v.toFixed(1)} tricks a round` },
  { id: 'sandbagger', icon: '🐙', title: 'Sandbagger', about: 'takes more than they bid',
    value: (p) => seasoned(p, p.optimism < 0 ? -p.optimism : null),
    show: (v) => `+${v.toFixed(1)} tricks a round` }
];

export function awards(stats) {
  return TITLES.flatMap(({ id, icon, title, about, value, show }) => {
    const running = stats.map((p) => [p, value(p)]).filter(([, v]) => v !== null);
    if (!running.length) return [];
    const top = Math.max(...running.map(([, v]) => v));
    const names = running.filter(([, v]) => v === top).map(([p]) => p.name);
    return [{ id, icon, title, about, names, value: show(top) }];
  });
}
