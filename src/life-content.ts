// The Life page's content collections: one JSON file each, so adding an entry needs no code change.
import { defineCollection, type SchemaContext } from 'astro:content';
import { file } from 'astro/loaders';
import { z } from 'astro/zod';

// The tests point this at fixtures to build a filled page that is never published.
const dir = process.env.LIFE_CONTENT ?? 'src/content/life';

// As exact as is known: a year, a month or a day.
const date = z
  .string()
  .regex(/^\d{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?$/, 'use YYYY, YYYY-MM or YYYY-MM-DD');
const text = z.string().trim().min(1);
const year = z.number().int().min(1990).max(2100);

type Image = SchemaContext['image'];
const photo = (image: Image) => ({ photo: image().optional(), alt: text.optional() });
const described = (entry: { photo?: unknown; alt?: string }) => !entry.photo || !!entry.alt;
const needsAlt = { message: 'a photo needs alt text', path: ['alt'] };

const json = (name: string) => file(`${dir}/${name}.json`);

export const lifeCollections = {
  runs: defineCollection({
    loader: json('runs'),
    schema: ({ image }: SchemaContext) =>
      z
        .strictObject({
          id: text,
          name: text.optional(),
          date,
          distance: text,
          time: z
            .string()
            .regex(/^\d{1,2}:[0-5]\d:[0-5]\d$/, 'use h:mm:ss')
            .optional(),
          headline: z.boolean().optional(),
          ...photo(image),
        })
        .refine(described, needsAlt),
  }),
  photos: defineCollection({
    loader: json('photos'),
    schema: ({ image }: SchemaContext) =>
      z.strictObject({ id: text, photo: image(), alt: text, place: text, year }),
  }),
  passport: defineCollection({
    loader: json('passport'),
    schema: z.strictObject({ id: text, country: text, city: text, date }),
  }),
  dives: defineCollection({
    loader: json('dives'),
    schema: ({ image }: SchemaContext) =>
      z
        .strictObject({ id: text, site: text, depth: z.number().positive(), date, ...photo(image) })
        .refine(described, needsAlt),
  }),
  watching: defineCollection({
    loader: json('watching'),
    schema: z.strictObject({ id: text, title: text, kind: z.enum(['film', 'series']) }),
  }),
  books: defineCollection({
    loader: json('books'),
    schema: z.strictObject({
      id: text,
      title: text,
      author: text,
      rating: z.number().int().min(1).max(5),
    }),
  }),
};
