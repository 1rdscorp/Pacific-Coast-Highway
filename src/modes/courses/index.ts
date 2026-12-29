/** What every map offers besides driving around, by the name of the map. One without an entry has only Free Drive: docs/ADDING_MAP_SECTIONS.md. */
import type { Course } from '../types';
import { BIG_SUR } from './bigSur';

const COURSES: Record<string, Course> = { 'big-sur': BIG_SUR };
const NOTHING: Course = { jobs: [], lessons: [] };

export const courseOf = (map: string): Course => (Object.hasOwn(COURSES, map) ? COURSES[map]! : NOTHING);
