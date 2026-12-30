import { defineCollection } from 'astro:content';
import { file, glob } from 'astro/loaders';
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

const base = {
  title: z.string(),
  date: z.coerce.date(),
  summary: z.string(),
  tags: z.array(z.string()).default([]),
};
const rating = z.number().min(0.5).max(5).multipleOf(0.5);
const blog = defineCollection({
  loader: glob({ pattern: '*.md', base: 'src/content/blog' }),
  schema: ({ image }) =>
    z.discriminatedUnion('kind', [
      z.strictObject({ ...base, kind: z.literal('post') }),
      z.strictObject({ ...base, kind: z.literal('movie'), year: z.number(), rating }),
      z.strictObject({
        ...base,
        kind: z.literal('tv'),
        year: z.number(),
        season: z.number().optional(),
        rating,
      }),
      z.strictObject({
        ...base,
        kind: z.literal('place'),
        area: z.string(),
        city: z.string(),
        map: z.url(),
        price: z.string().optional(),
        ordered: z.string().optional(),
        rating,
      }),
      z.strictObject({
        ...base,
        kind: z.literal('recipe'),
        photo: image(),
        alt: z.string(),
        servings: z.number(),
        prep: z.number(),
        cook: z.number(),
        ingredients: z.array(z.string()),
        steps: z.array(z.string()),
      }),
    ]),
});

export const collections = { blog, roles, education, ...lifeCollections };
