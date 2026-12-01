export interface RoadGeometry {
  width: number;
  height: number;
  horizonY: number;
  bottomY: number;
  topHalfWidth: number;
  bottomHalfWidth: number;
  playerBaseY: number;
  playerScale: number;
}

export function getRoadGeometry(width: number, height: number): RoadGeometry {
  'worklet';

  const horizonY = height * 0.32;
  const bottomY = height;
  const topHalfWidth = width * 0.17;
  const bottomHalfWidth = width * 0.46;
  const playerBaseY = height * 0.78;

  const depth = Math.max(0, Math.min(1, (playerBaseY - horizonY) / (bottomY - horizonY)));

  return {
    width,
    height,
    horizonY,
    bottomY,
    topHalfWidth,
    bottomHalfWidth,
    playerBaseY,
    playerScale: 0.72 + depth * 0.28,
  };
}

export function roadHalfWidthAtY(geometry: RoadGeometry, y: number): number {
  'worklet';

  const span = Math.max(1, geometry.bottomY - geometry.horizonY);
  const t = Math.max(0, Math.min(1, (y - geometry.horizonY) / span));
  return geometry.topHalfWidth + (geometry.bottomHalfWidth - geometry.topHalfWidth) * t;
}

/**
 * Converts a continuous lane position (0..2) into an x coordinate at a given
 * road depth.
 */
export function laneCenterAtY(
  geometry: RoadGeometry,
  laneVisual: number,
  y: number,
): number {
  'worklet';

  const halfWidth = roadHalfWidthAtY(geometry, y);
  const spacing = (halfWidth * 2) / 3;
  return geometry.width / 2 + (laneVisual - 1) * spacing;
}

export function laneEdgeAtY(
  geometry: RoadGeometry,
  boundary: 0.5 | 1.5,
  y: number,
): number {
  'worklet';

  const halfWidth = roadHalfWidthAtY(geometry, y);
  return geometry.width / 2 + (boundary - 1) * ((halfWidth * 2) / 3);
}
