import * as fc from "fast-check";
import { expect, test } from "vitest";

import { filePath } from "../test/file-names";
import { pathParts } from "./path-parts";

test.each([
  ["src/admin/quota-chart.module.css", "src/admin/", "quota-chart.mo", "dule.css"],
  ["README.md", "", "R", "EADME.md"],
  ["a.txt", "", "", "a.txt"],
  ["some/Notes of the day.txt", "some/", "Notes of the", " day.txt"],
  ["vendor/library/", "vendor/", "", "library/"],
  ["library/", "", "", "library/"],
  ["a", "", "", "a"],
])("%j is in %j, and its name starts with %j, and ends with %j", (path, folders, start, end) => {
  expect(pathParts(path)).toStrictEqual({ folders, start, end });
});

test("a path is the folders it's in, then its name, in two parts", () => {
  fc.assert(
    fc.property(filePath, fc.constantFrom("", "/"), (path, slash) => {
      const { folders, start, end } = pathParts(path + slash);
      const [name = "", ...parents] = path.split("/").toReversed();

      expect(folders).toBe(
        parents
          .map((folder) => `${folder}/`)
          .toReversed()
          .join(""),
      );
      expect(start + end).toBe(name + slash);
    }),
  );
});
