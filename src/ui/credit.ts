/** The map data credit that must stay visible wherever the map is offered. The full list is in the controls panel. */
import { el } from './dom';

export const creditLine = (): HTMLElement => el('p', { class: 'credit' },
  'Map data ',
  el('a', { href: 'https://www.openstreetmap.org/copyright', target: '_blank', rel: 'noopener' }, '© OpenStreetMap contributors'),
  '. Terrain, sea floor and aerial photos: USGS, NOAA, USDA.',
);
