// Seasons for Pasture Manager: the wet/dry cycle and the
// dry-season squeeze.
//
// The year runs wet season, then dry season, 75 seconds each.
// The dry season is the game's pressure: grass regrows at half
// speed, and every goat loses a little extra health each second
// unless it is grazing good grass or being fed the blend. The sky
// shows it too — the pale blue wet-season haze warms into a dry,
// dusty gold. Survive the dry season with the herd intact and
// the market will carry you to the profit target.

import * as THREE from 'three';

const SEASON_SECONDS = 75;
const DRY_REGROW_FACTOR = 0.5; // grass regrows half as fast
const DRY_HEALTH_DRAIN = 0.9; // extra health lost per goat per second

const WET = {
  sky: new THREE.Color(0xbfd9ff),
  fog: new THREE.Color(0xcfd9e8),
  sun: new THREE.Color(0xfff2d9),
  sunIntensity: 2.2,
};

const DRY = {
  sky: new THREE.Color(0xe8d9a8),
  fog: new THREE.Color(0xe0d0a8),
  sun: new THREE.Color(0xffdf9e),
  sunIntensity: 2.6,
};

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

export function createSeasons(scene, sky) {
  let seasonIndex = 0; // 0 = wet, 1 = dry, then wet again
  let seasonTime = 0;
  let dryAmount = 0; // 0 = fully wet look, 1 = fully dry look

  const skyColor = new THREE.Color();
  const fogColor = new THREE.Color();
  const sunColor = new THREE.Color();

  const seasons = {
    get name() {
      return seasonIndex % 2 === 0 ? 'Wet season' : 'Dry season';
    },
    get seasonNumber() {
      return Math.floor(seasonIndex / 2) + 1;
    },
    get secondsLeft() {
      return SEASON_SECONDS - seasonTime;
    },
    // Grass regrowth factor for the current season.
    get grassFactor() {
      return seasonIndex % 2 === 0 ? 1 : DRY_REGROW_FACTOR;
    },
    get isDry() {
      return seasonIndex % 2 === 1;
    },
    status() {
      return `${seasons.name} · Year ${seasons.seasonNumber} · ${Math.ceil(seasons.secondsLeft)}s left`;
    },
    // Save-game snapshot: which season, and how far through it.
    // The sky tint re-eases from the season on the next frames.
    snapshot() {
      return { seasonIndex, seasonTime };
    },
    restore(state) {
      seasonIndex = state.seasonIndex ?? 0;
      seasonTime = state.seasonTime ?? 0;
      dryAmount = seasons.isDry ? 1 : 0;
    },
    update(deltaSeconds, goats) {
      seasonTime += deltaSeconds;
      if (seasonTime >= SEASON_SECONDS) {
        seasonTime -= SEASON_SECONDS;
        seasonIndex += 1;
      }
      // Ease the sky toward the current season's palette so the
      // change reads as weather turning, not a switch flipping.
      const target = seasons.isDry ? 1 : 0;
      dryAmount = clamp(dryAmount + (target - dryAmount) * Math.min(1, deltaSeconds * 0.5), 0, 1);
      skyColor.copy(WET.sky).lerp(DRY.sky, dryAmount);
      fogColor.copy(WET.fog).lerp(DRY.fog, dryAmount);
      sunColor.copy(WET.sun).lerp(DRY.sun, dryAmount);
      scene.background.copy(skyColor);
      scene.fog.color.copy(fogColor);
      if (sky.sun) {
        sky.sun.color.copy(sunColor);
        sky.sun.intensity = WET.sunIntensity + (DRY.sunIntensity - WET.sunIntensity) * dryAmount;
      }
      // The dry season wears the herd down: every goat loses a
      // little health each second, on top of the grazing effects
      // the feed system already applies.
      if (seasons.isDry) {
        for (const goat of goats) {
          goat.health = clamp(goat.health - DRY_HEALTH_DRAIN * deltaSeconds, 0, 100);
        }
      }
    },
  };

  return seasons;
}
