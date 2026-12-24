import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Catalog, Features, SectionManifest } from '../../src/map/types';
import { MAPS } from './helpers';

const catalog = JSON.parse(readFileSync(resolve(MAPS, 'index.json'), 'utf8')) as Catalog;

describe('map catalogue', () => {
  it('lists Big Sur as ready and the later sections as planned', () => {
    const status = Object.fromEntries(catalog.sections.map((s) => [s.id, s.status]));
    expect(status['big-sur']).toBe('ready');
    for (const id of ['monterey', 'san-simeon', 'malibu', 'santa-monica']) expect(status[id], id).toBe('planned');
    expect(catalog.sections.some((s) => s.id === catalog.default && s.status === 'ready')).toBe(true);
  });

  it('every ready section has a complete set of files and credits its data', () => {
    for (const s of catalog.sections.filter((q) => q.status === 'ready')) {
      const manifestPath = resolve(MAPS, s.path!);
      expect(existsSync(manifestPath), s.id).toBe(true);
      const m = JSON.parse(readFileSync(manifestPath, 'utf8')) as SectionManifest;
      const dir = resolve(manifestPath, '..');
      for (const f of [m.road.file, m.shore.file, m.features, ...m.terrain.packs.map((p) => p.file)]) {
        expect(existsSync(resolve(dir, f)), `${s.id}/${f}`).toBe(true);
      }
      expect(m.attribution.join(' ')).toContain('OpenStreetMap contributors');
      const f = JSON.parse(readFileSync(resolve(dir, m.features), 'utf8')) as Features;
      expect(f.landmarks.length).toBeGreaterThan(0);
      const length = (m.road.stations - 1) * m.road.spacing;
      for (const l of f.landmarks) {
        expect(l.start).toBeGreaterThanOrEqual(0);
        expect(l.s).toBeLessThanOrEqual(length);
      }
    }
  });
});

describe('road signs', () => {
  it('every plate named in the map has a picture', () => {
    const drawn = ['postmile', 'street', 'park', 'distance'];
    const index = JSON.parse(readFileSync(resolve(MAPS, '../signs/index.json'), 'utf8')) as { plates: Record<string, unknown> };
    for (const s of catalog.sections.filter((q) => q.status === 'ready')) {
      const f = JSON.parse(readFileSync(resolve(MAPS, s.path!, '..', 'features.json'), 'utf8')) as Features;
      for (const sign of f.signs) {
        for (const p of sign.plates) {
          if (drawn.includes(p)) continue;
          expect(index.plates[p], p).toBeDefined();
          expect(existsSync(resolve(MAPS, `../signs/${p}.svg`)), p).toBe(true);
        }
      }
    }
  });
});
