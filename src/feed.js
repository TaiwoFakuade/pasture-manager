// Feed and health for Pasture Manager.
//
// The phytogenic blend is Juwon's real MSc work: orange peel,
// oregano and scent leaf, fed to West African Dwarf goats. In the
// game each supplement is a button (or keys 1, 2, 3) that feeds the
// goats in the herder's paddock. The numbers are game mechanics,
// not trial results — the science they point at is that phytogenic
// blends support rumen fermentation and can cut methane.
//
// Each goat carries two meters:
//   health  — rumen health, 0..100. Grazing good grass builds it;
//             grazing a bare paddock wears it down.
//   methane — a methane index, 0..100, lower is better. It drifts
//             up when the herd is unhealthy and drops when the
//             blend is fed.
// Feeding has a short cooldown per supplement, so the player
// chooses what the herd needs instead of spamming one button.

const COOLDOWN_SECONDS = 20;

// Which paddock contains (x, z)? -1 if outside the pasture.
export function paddockIndexAt(paddocks, x, z) {
  for (let i = 0; i < paddocks.length; i++) {
    const p = paddocks[i];
    if (x >= p.minX && x <= p.maxX && z >= p.minZ && z <= p.maxZ) return i;
  }
  return -1;
}

export const SUPPLEMENTS = [
  {
    id: 'orange-peel',
    key: '1',
    name: 'Orange peel',
    health: 6,
    methane: -4,
    note: 'fibre and citrus oils — steady rumen support',
  },
  {
    id: 'oregano',
    key: '2',
    name: 'Oregano',
    health: 3,
    methane: -10,
    note: 'essential oils — the strongest methane cut',
  },
  {
    id: 'scent-leaf',
    key: '3',
    name: 'Scent leaf',
    health: 9,
    methane: -2,
    note: 'the biggest health lift of the three',
  },
];

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

export function createFeed(paddocks) {
  const cooldowns = {};
  for (const supplement of SUPPLEMENTS) cooldowns[supplement.id] = 0;
  let lastMessage = 'Feed the goats in your paddock — keys 1, 2 or 3.';

  const feed = {
    message: lastMessage,
    // Feed every goat in the herder's paddock with one supplement.
    // Returns a message for the HUD either way.
    feedInPaddock(paddockIndex, supplementId, goats) {
      const supplement = SUPPLEMENTS.find((s) => s.id === supplementId);
      if (!supplement) return;
      if (paddockIndex < 0) {
        lastMessage = 'Step inside a paddock to feed the goats.';
        feed.message = lastMessage;
        return;
      }
      if (cooldowns[supplement.id] > 0) {
        lastMessage = `${supplement.name} is resting — ${Math.ceil(cooldowns[supplement.id])}s left.`;
        feed.message = lastMessage;
        return;
      }
      const fed = goats.filter((goat) => goat.paddock === paddockIndex);
      if (fed.length === 0) {
        lastMessage = `No goats in Paddock ${paddocks[paddockIndex].name} right now — call the herd over first.`;
        feed.message = lastMessage;
        return;
      }
      for (const goat of fed) {
        goat.health = clamp(goat.health + supplement.health, 0, 100);
        goat.methane = clamp(goat.methane + supplement.methane, 0, 100);
      }
      cooldowns[supplement.id] = COOLDOWN_SECONDS;
      const noun = fed.length === 1 ? 'goat' : 'goats';
      lastMessage = `Fed ${supplement.name} to ${fed.length} ${noun} in Paddock ${paddocks[paddockIndex].name} (+${supplement.health} health, ${supplement.methane} methane).`;
      feed.message = lastMessage;
    },
    update(deltaSeconds, goats, grassLevels) {
      for (const key of Object.keys(cooldowns)) {
        cooldowns[key] = Math.max(0, cooldowns[key] - deltaSeconds);
      }
      for (const goat of goats) {
        const grass = grassLevels[goat.paddock];
        if (goat.state === 'graze') {
          // Good grass builds rumen health; a bare paddock wears it down.
          goat.health = clamp(goat.health + (grass > 0.35 ? 0.6 : grass > 0.15 ? -0.2 : -0.8) * deltaSeconds, 0, 100);
        } else {
          // A goat that is not eating slowly gets hungry.
          goat.health = clamp(goat.health - 0.05 * deltaSeconds, 0, 100);
        }
        // Methane drifts toward 45 when the herd is settled, and
        // climbs when health is poor.
        const target = goat.health < 50 ? 70 : 45;
        goat.methane = clamp(goat.methane + (target - goat.methane) * 0.02 * deltaSeconds, 0, 100);
      }
    },
    // Herd averages for the HUD, plus per-supplement cooldowns.
    summary(goats) {
      const health = goats.reduce((sum, goat) => sum + goat.health, 0) / goats.length;
      const methane = goats.reduce((sum, goat) => sum + goat.methane, 0) / goats.length;
      return {
        health,
        methane,
        cooldowns: { ...cooldowns },
      };
    },
  };

  return feed;
}
