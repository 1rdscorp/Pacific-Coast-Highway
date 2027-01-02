/** Gives every trail of a map its net, and has the strip beside it made anew when the land under it arrives. */
import { drawnGround } from '../../world/road/drawnGround';
import type { MapSection } from '../MapSection';
import type { TrailShape } from '../types';
import { TrailRelief } from './relief';
import { TrailGrid } from './TrailGrid';

/** A trail of which trails.json says nothing: gentle ground with two worn tracks. */
const GENTLE: TrailShape = { rough: 0.04, obstacles: [] };

export function layNets(section: Pick<MapSection, 'byways' | 'trails' | 'manifest' | 'tile' | 'events'>): void {
  const land = drawnGround(section);
  const nets = section.byways.filter(({ kind }) => kind === 'trail')
    .map((trail) => (trail.net = new TrailGrid(trail, new TrailRelief(section.trails[trail.id] ?? GENTLE, trail.length, trail.returns, !trail.joins), land)));
  if (!nets.length) return;
  section.events.on('add', ({ level, x0, z0, size }) => {
    if (level === 0) for (const net of nets) net.landAt(x0, z0, size);
  });
}
