// Save game for Pasture Manager: one slot in localStorage.
//
// The save is a plain snapshot of the season in progress — money
// and the market clock, the season clock, grass levels, every
// goat (paddock, position, health, methane) and where the herder
// is standing. main.js autosaves every few seconds while playing
// and whenever the tab is hidden, so closing the browser mid-
// season loses nothing. Winning or losing clears the slot: the
// next visit starts a fresh season.
//
// The shape is versioned so a future change can migrate or safely
// ignore an old save instead of crashing on it.

const SAVE_KEY = 'pasture-manager-save-v1';
const SAVE_VERSION = 1;

export function saveGame(state) {
  try {
    window.localStorage.setItem(
      SAVE_KEY,
      JSON.stringify({ version: SAVE_VERSION, savedAt: Date.now(), ...state }),
    );
    return true;
  } catch {
    // Storage full or refused (private browsing): the game keeps
    // running, it just cannot be resumed.
    return false;
  }
}

// Returns the saved state, or null when there is no usable save.
export function loadGame() {
  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const state = JSON.parse(raw);
    if (state.version !== SAVE_VERSION) return null;
    if (!Array.isArray(state.goats) || state.goats.length === 0) return null;
    if (!Array.isArray(state.grassLevels) || state.grassLevels.length !== 4) return null;
    if (typeof state.money !== 'number') return null;
    return state;
  } catch {
    return null;
  }
}

export function clearSave() {
  try {
    window.localStorage.removeItem(SAVE_KEY);
  } catch {
    // Nothing to clear if storage is unavailable.
  }
}
