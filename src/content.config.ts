import { defineCollection } from 'astro:content';
import { file } from 'astro/loaders';
import { z } from 'astro/zod';
import { lifeCollections } from './life-content';

const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const year = z.number().int().min(1990).max(2100);

const roles = defineCollection({
  loader: file('src/content/roles.json'),
  // No `end` means the role is current.
  schema: z.strictObject({
    id: z.string(),
    title: z.string(),
    company: z.string(),
    start: month,
    end: month.optional(),
    summary: z.string(),
  }),
});

const education = defineCollection({
  loader: file('src/content/education.json'),
  schema: z.strictObject({
    id: z.string(),
    course: z.string(),
    school: z.string(),
    start: year,
    end: year,
    note: z.string().optional(),
  }),
});

export const collections = { roles, education, ...lifeCollections };
