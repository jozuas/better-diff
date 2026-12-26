import { Refusal } from "./github-state";
import type { Document, Field, Json, Selection, Variables } from "./graphql";

export type Value = Json | undefined | Thing | Value[];

// An object of GitHub's, by its type, with its fields, but for those that take arguments, or lead back
// to what they're of, which come from functions.
export class Thing {
  readonly type: string;
  readonly fields: Readonly<Record<string, Value>>;
  readonly asked: Readonly<Record<string, (args: Variables) => Value>>;

  constructor(type: string, fields: Thing["fields"], asked: Thing["asked"] = {}) {
    this.type = type;
    this.fields = fields;
    this.asked = asked;
  }
}

interface Answered {
  data: Json;
  errors: Json[];
}

// The fields selected of a thing, by what the answer has them as, with what's selected of each in
// more than one place together.
function fieldsOf(
  selected: readonly Selection[],
  type: string,
  fragments: Document["fragments"],
): Map<string, Field> {
  const fields = new Map<string, Field>();

  function add(field: Field): void {
    const before = fields.get(field.alias)?.selected ?? [];

    fields.set(
      field.alias,
      field.selected === undefined ? field : { ...field, selected: [...before, ...field.selected] },
    );
  }

  for (const selection of selected) {
    if (selection.kind === "field") {
      add(selection.field);
    } else {
      const fragment =
        selection.kind === "spread" ? fragments.get(selection.name) : selection.fragment;

      if (fragment !== undefined && (fragment.on ?? type) === type) {
        for (const field of fieldsOf(fragment.selected, type, fragments).values()) {
          add(field);
        }
      }
    }
  }

  return fields;
}

// What the document asks of the root, with null for what GitHub refuses, and why. `missing` gives
// what it answers of a field the thing hasn't.
export function answerOf(
  { selected: asked, fragments, variables: declared }: Document,
  given: Variables,
  root: Thing,
  missing: (thing: Thing, name: string, args: Variables) => Value,
): Answered {
  const errors: Json[] = [];

  const variables = Object.fromEntries(
    [...declared].flatMap(([name, { usual }]): [string, Json][] => {
      const value = given[name] ?? usual;

      return value === undefined ? [] : [[name, value]];
    }),
  );

  function jsonOf(value: Value, selected: readonly Selection[], path: (string | number)[]): Json {
    if (Array.isArray(value)) {
      return value.map((item, index) => jsonOf(item, selected, [...path, index]));
    }

    if (!(value instanceof Thing)) {
      return value ?? null;
    }

    const thing = value;
    const { type, fields, asked: byArguments } = thing;

    function answer({ alias, name, args, selected: inside = [] }: Field): Json {
      const passed = Object.fromEntries(
        args.map((arg) => [arg.name, arg.given(variables) ?? null]),
      );

      try {
        const byArgument = byArguments[name];
        const field = byArgument === undefined ? fields[name] : byArgument(passed);

        return jsonOf(field === undefined ? missing(thing, name, passed) : field, inside, [
          ...path,
          alias,
        ]);
      } catch (error) {
        if (!(error instanceof Refusal)) {
          throw error;
        }

        errors.push({
          type: error.type,
          path: [...path, alias],
          locations: [{ line: 1, column: 1 }],
          message: error.message,
        });

        return null;
      }
    }

    return Object.fromEntries(
      [...fieldsOf(selected, type, fragments)].map(([alias, field]) => [
        alias,
        field.name === "__typename" ? type : answer(field),
      ]),
    );
  }

  return { data: jsonOf(root, asked, []), errors };
}
