// Economy for Pasture Manager: market days, money, buying and
// selling goats.
//
// The farm starts with ₦50,000 and a season profit target of
// ₦150,000. Market day opens on a cycle — a short window every
// couple of minutes — and prices move with demand each time it
// opens, so selling a healthy goat on a good day pays more than
// selling a thin one on a bad day. Buying grows the herd (up to
// 10 goats); selling shrinks it. Feeding the phytogenic blend
// costs ₦300 a feed, so the blend is a real choice, not a free
// button.
//
// Win: reach the profit target. Lose: the herd is gone, or its
// average rumen health collapses to 15 or below.

const START_MONEY = 50000;
const PROFIT_TARGET = 150000;
const MAX_HERD = 10;
const FEED_COST = 300;
const BASE_SELL_PRICE = 45000;
const BASE_BUY_PRICE = 35000;
// Market opens 30 s into the game, then every 100 s, for 25 s.
const FIRST_MARKET_AT = 30;
const MARKET_INTERVAL = 100;
const MARKET_OPEN_SECONDS = 25;
const COLLAPSE_HEALTH = 15;

// Prices are rounded to the nearest ₦500, like a real market stall.
function roundPrice(amount) {
  return Math.round(amount / 500) * 500;
}

export function formatNaira(amount) {
  return `₦${Math.round(amount).toLocaleString('en-US')}`;
}

export function createEconomy() {
  let money = START_MONEY;
  let marketTimer = FIRST_MARKET_AT;
  let marketOpen = false;
  let marketLeft = 0;
  // Demand is rolled fresh every time the market opens.
  let demand = 1;
  let lastMessage = 'Market day opens soon — keep the herd healthy.';

  const economy = {
    message: lastMessage,
    get money() {
      return money;
    },
    get target() {
      return PROFIT_TARGET;
    },
    get feedCost() {
      return FEED_COST;
    },
    get marketOpen() {
      return marketOpen;
    },
    get sellPrice() {
      return roundPrice(BASE_SELL_PRICE * demand);
    },
    get buyPrice() {
      return roundPrice(BASE_BUY_PRICE * demand);
    },
    // What one goat is worth right now: a healthy goat sells for
    // close to the headline price, a thin one for much less.
    priceFor(goat) {
      const condition = 0.4 + 0.6 * (goat.health / 100);
      return roundPrice(BASE_SELL_PRICE * condition * demand);
    },
    // Human-readable market status for the HUD.
    marketStatus() {
      if (marketOpen) return `Market day! Closes in ${Math.ceil(marketLeft)}s`;
      return `Market opens in ${Math.ceil(marketTimer)}s`;
    },
    // Spend money if the farm can afford it. Returns true when paid.
    spend(amount) {
      if (money < amount) return false;
      money -= amount;
      return true;
    },
    // Sell the goat nearest the herder. The buyer pays for the
    // condition it is in, so a well-fed goat is worth more.
    sellNearest(herd, herderPosition) {
      if (!marketOpen) {
        lastMessage = 'The market is closed — it opens on market day.';
        economy.message = lastMessage;
        return;
      }
      const goat = herd.removeNearest(herderPosition, 30);
      if (!goat) {
        lastMessage = 'No goat near you to sell — call the herd over first.';
        economy.message = lastMessage;
        return;
      }
      const price = economy.priceFor(goat);
      money += price;
      lastMessage = `Sold a goat for ${formatNaira(price)} (health ${Math.round(goat.health)}%).`;
      economy.message = lastMessage;
    },
    // Buy a young goat. It joins the herd in the herder's paddock,
    // healthy but unproven, at the day's buy price.
    buyGoat(herd, paddocks, herderPosition, paddockIndex) {
      if (!marketOpen) {
        lastMessage = 'The market is closed — it opens on market day.';
        economy.message = lastMessage;
        return;
      }
      if (herd.goats.length >= MAX_HERD) {
        lastMessage = `The herd is full at ${MAX_HERD} goats — sell one first.`;
        economy.message = lastMessage;
        return;
      }
      const price = economy.buyPrice;
      if (money < price) {
        lastMessage = `A goat costs ${formatNaira(price)} — you have ${formatNaira(money)}.`;
        economy.message = lastMessage;
        return;
      }
      if (paddockIndex < 0) {
        lastMessage = 'Step inside a paddock to bring a new goat in.';
        economy.message = lastMessage;
        return;
      }
      const bounds = paddocks[paddockIndex];
      const x = Math.min(Math.max(herderPosition.x + 2, bounds.minX + 4), bounds.maxX - 4);
      const z = Math.min(Math.max(herderPosition.z + 2, bounds.minZ + 4), bounds.maxZ - 4);
      money -= price;
      herd.addGoat(paddockIndex, x, z);
      lastMessage = `Bought a young goat for ${formatNaira(price)}. Herd: ${herd.goats.length}.`;
      economy.message = lastMessage;
    },
    // Advance the market clock. Opens and closes the market and
    // rolls a fresh demand each time it opens.
    update(deltaSeconds) {
      if (marketOpen) {
        marketLeft -= deltaSeconds;
        if (marketLeft <= 0) {
          marketOpen = false;
          marketTimer = MARKET_INTERVAL;
          lastMessage = 'Market day is over — prices reset next time.';
          economy.message = lastMessage;
        }
        return;
      }
      marketTimer -= deltaSeconds;
      if (marketTimer <= 0) {
        marketOpen = true;
        marketLeft = MARKET_OPEN_SECONDS;
        // Demand swings ±15%: some market days pay better than others.
        demand = 0.85 + Math.random() * 0.3;
        lastMessage = demand >= 1
          ? 'Market day! Demand is strong — good day to sell.'
          : 'Market day! Demand is soft — prices are down.';
        economy.message = lastMessage;
      }
    },
    // Save-game snapshot: everything the market clock needs to
    // resume exactly where it left off.
    snapshot() {
      return { money, marketTimer, marketOpen, marketLeft, demand };
    },
    restore(state) {
      money = state.money;
      marketTimer = state.marketTimer ?? FIRST_MARKET_AT;
      marketOpen = Boolean(state.marketOpen);
      marketLeft = state.marketLeft ?? 0;
      demand = state.demand ?? 1;
      lastMessage = 'Welcome back — the season continues.';
      economy.message = lastMessage;
    },
    // Win or lose? Returns { result: 'win' | 'lose', reason } or null.
    checkEnd(goats) {      if (money >= PROFIT_TARGET) {
        return {
          result: 'win',
          reason: `You reached ${formatNaira(PROFIT_TARGET)} — the season turned a profit.`,
        };
      }
      if (goats.length === 0) {
        return { result: 'lose', reason: 'The herd is gone — nothing left to manage.' };
      }
      const health = goats.reduce((sum, goat) => sum + goat.health, 0) / goats.length;
      if (health <= COLLAPSE_HEALTH) {
        return {
          result: 'lose',
          reason: `Herd health collapsed to ${Math.round(health)}% — the goats could not recover.`,
        };
      }
      return null;
    },
  };

  return economy;
}
