import { z } from "zod";

const hash = z.string().regex(/^[0-9a-f]+$/u);

const lineOnSide = {
  side: z.enum(["old", "new"]),
  line: z.int().positive(),
  anchor: z
    .object({ text: z.string(), before: z.array(z.string()), after: z.array(z.string()) })
    .exactOptional(),
};

// What a workspace's review was read by as of 75321cb, before comments could be on lines of a merge
// base, as an app opened before the plugin was updated still reads it. Frozen: a change of the
// review's schema doesn't change it here.
export const review = z.object({
  comments: z.array(
    z.object({
      path: z.string(),
      ...lineOnSide,
      start: z.object(lineOnSide).exactOptional(),
      id: z.int().positive(),
      body: z.string(),
    }),
  ),
  message: z.string(),
  reviewed: z.object({ tree: hash, sent: z.int() }).exactOptional(),
  marks: z
    .array(z.object({ path: z.string(), version: z.string(), kept: hash.exactOptional() }))
    .default([]),
});
