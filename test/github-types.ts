import { schema } from "./github-schema";
import type { Argument, Document, Field, Selection, Variables } from "./graphql";

interface FieldType {
  type: string;
  args: Map<string, string>;
}

// Each type's fields, by its name and theirs.
const types = new Map(
  Array.from(schema.matchAll(/^type (?<name>\w+) \{\n(?<fields>.*?)^\}/gmsu), ({ groups }) => [
    groups?.["name"] ?? "",
    new Map<string, FieldType>(
      Array.from(
        (groups?.["fields"] ?? "").matchAll(
          /^ {2}(?<field>\w+)(?:\((?<args>.*)\))?: (?<type>\S+)$/gmu,
        ),
        ({ groups: field }) => [
          field?.["field"] ?? "",
          {
            type: field?.["type"] ?? "",
            args: new Map(
              Array.from(
                (field?.["args"] ?? "").matchAll(/(?<arg>\w+): (?<of>[^,]+)/gu),
                ({ groups: arg }) => [arg?.["arg"] ?? "", arg?.["of"] ?? ""],
              ),
            ),
          },
        ],
      ),
    ),
  ]),
);

// What's wrong with the arguments a field's given.
function wrongArguments(
  { name, args }: Field,
  taken: ReadonlyMap<string, string>,
  { variables }: Document,
): string[] {
  const missing = [...taken].flatMap(([arg, type]) =>
    type.endsWith("!") && !args.some((given) => given.name === arg)
      ? [`Field '${name}' is missing required arguments: ${arg}`]
      : [],
  );

  return [
    ...missing,
    ...args.flatMap(({ name: arg, variable }: Argument) => {
      const type = taken.get(arg);

      if (type === undefined) {
        return [`Field '${name}' doesn't accept argument '${arg}'`];
      }

      if (variable === undefined) {
        return [];
      }

      const declared = variables.get(variable)?.type ?? "nothing";

      return declared === type || declared === `${type}!`
        ? []
        : [`Type mismatch on variable $${variable} and argument ${arg} (${declared} / ${type})`];
    }),
  ];
}

// What's wrong with what's selected of a type, in GitHub's words.
function wrongSelection(
  selected: readonly Selection[],
  type: string,
  document: Document,
): string[] {
  const fields = types.get(type);

  if (fields === undefined) {
    return [`No such type ${type}, so it can't be a fragment condition`];
  }

  return selected.flatMap((selection) => {
    if (selection.kind === "spread") {
      const fragment = document.fragments.get(selection.name);

      return fragment === undefined
        ? [`Fragment ${selection.name} was used, but not defined`]
        : wrongSelection(fragment.selected, fragment.on ?? type, document);
    }

    if (selection.kind === "fragment") {
      return wrongSelection(selection.fragment.selected, selection.fragment.on ?? type, document);
    }

    const { name, selected: inside } = selection.field;

    if (name === "__typename") {
      return [];
    }

    const field = fields.get(name);

    if (field === undefined) {
      return [`Field '${name}' doesn't exist on type '${type}'`];
    }

    const of = field.type.replaceAll(/[[\]!]/gu, "");
    const wrong = wrongArguments(selection.field, field.args, document);

    if (types.has(of)) {
      return inside === undefined
        ? [...wrong, `Field '${name}' returns ${of} but has no selections`]
        : [...wrong, ...wrongSelection(inside, of, document)];
    }

    return inside === undefined ? wrong : [...wrong, `Selections can't be made on ${of}`];
  });
}

// The variables and fragments used in what's selected, and in the fragments it names.
function usedIn(selected: readonly Selection[]): string[] {
  return selected.flatMap((selection) => {
    if (selection.kind === "spread") {
      return [selection.name];
    }

    if (selection.kind === "fragment") {
      return usedIn(selection.fragment.selected);
    }

    const { args, selected: inside = [] } = selection.field;

    return [...args.flatMap(({ uses }) => uses.map((name) => `$${name}`)), ...usedIn(inside)];
  });
}

// What GitHub would refuse the document for before it does any of it, in its words. A variable the
// document doesn't declare is wrong too, though GitHub ignores it.
export function wrongWith(document: Document, given: Variables): string[] {
  const { operation, variables, selected, fragments } = document;

  const used = new Set([
    ...usedIn(selected),
    ...[...fragments.values()].flatMap((fragment) => usedIn(fragment.selected)),
  ]);

  return [
    ...wrongSelection(selected, operation === "mutation" ? "Mutation" : "Query", document),
    ...[...variables.keys()].flatMap((name) =>
      used.has(`$${name}`) ? [] : [`Variable $${name} is declared but not used`],
    ),
    ...[...variables].flatMap(([name, { type, usual }]) =>
      type.endsWith("!") && (given[name] ?? usual ?? null) === null
        ? [`Variable $${name} of type ${type} was provided invalid value`]
        : [],
    ),
    ...Object.keys(given).flatMap((name) =>
      variables.has(name) ? [] : [`Variable $${name} isn't declared`],
    ),
    ...[...fragments.keys()].flatMap((name) =>
      used.has(name) ? [] : [`Fragment ${name} was defined, but not used`],
    ),
  ];
}
