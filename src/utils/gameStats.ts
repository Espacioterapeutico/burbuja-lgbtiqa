export interface RoomGameStats {
  winsByPin: Record<string, { name: string; wins: number }>;
  draws: number;
  streakPin: string | null;
  streakName: string | null;
  streakCount: number;
  gamesPlayed: number;
}

export function createEmptyGameStats(): RoomGameStats {
  return {
    winsByPin: {},
    draws: 0,
    streakPin: null,
    streakName: null,
    streakCount: 0,
    gamesPlayed: 0
  };
}

export function recordGameWin(
  prev: RoomGameStats | undefined,
  winner: { pin: string; name: string } | null
): RoomGameStats {
  const base = prev ? { ...prev, winsByPin: { ...prev.winsByPin } } : createEmptyGameStats();
  base.gamesPlayed += 1;

  if (!winner || !winner.pin) {
    base.draws += 1;
    base.streakPin = null;
    base.streakName = null;
    base.streakCount = 0;
    return base;
  }

  const cleanPin = winner.pin.toUpperCase().trim();
  const current = base.winsByPin[cleanPin]?.wins || 0;
  base.winsByPin[cleanPin] = {
    name: winner.name,
    wins: current + 1
  };

  if (base.streakPin === cleanPin) {
    base.streakCount += 1;
    base.streakName = winner.name;
  } else {
    base.streakPin = cleanPin;
    base.streakName = winner.name;
    base.streakCount = 1;
  }

  return base;
}
