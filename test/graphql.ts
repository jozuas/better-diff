import { z } from "zod";

export type Json = z.core.util.JSONType;

export type Variables = Readonly<Record<string, Json>>;

interface Value {
  // The variable it is, if it's one, and those it has in it.
  variable: string | undefined;
  uses: string[];
  // What it comes to.
  given: (variables: Variables) => Json | undefined;
}

// A field's argument.
export interface Argument extends Value {
  name: string;
}

export interface Field {
  // What the answer has it as, which is its name unless it's given another.
  alias: string;
  name: string;
  args: Argument[];
  // Undefined where it asks for nothing of the field but itself.
  selected: Selection[] | undefined;
}

// What's selected of an object, only where it's of the type, if there's one.
interface Fragment {
  on: string | undefined;
  selected: Selection[];
}

export type Selection =
  | { kind: "field"; field: Field }
  | { kind: "fragment"; fragment: Fragment }
  // A fragment by its name.
  | { kind: "spread"; name: string };

export interface Document {
  // `query` or `mutation`.
  operation: string;
  name: string | undefined;
  // Each variable's type, as `[Int!]`, and what it is where it isn't given, by its name.
  variables: Map<string, { type: string; usual: Json | undefined }>;
  selected: Selection[];
  fragments: Map<string, Fragment>;
}

// A name, a string, a number, a sign, or a character GraphQL has no use for, but for what separates
// them: whitespace, commas and comments.
const tokens = /[\s,]+|#[^\n]*|(?<token>\w+|"(?:[^"\\\n]|\\.)*"|-?\d[\d.]*|\.{3}|.)/gsu;

interface Reader {
  // The next token, or an empty string at the end.
  next: () => string;
  // Takes the next token, and gives it.
  take: () => string;
  // Takes the next token if it's this one, and says whether it was.
  takes: (token: string) => boolean;
  // Takes the next token, which has to be this one.
  expect: (token: string) => void;
  // Reads each until the token that ends them, which it takes too.
  until: <T>(end: string, read: () => T) => T[];
}

function readerOf(text: string): Reader {
  const left = Array.from(text.matchAll(tokens), ({ groups }) => groups?.["token"] ?? "").filter(
    (token) => token !== "",
  );

  let at = 0;

  function next(): string {
    return left[at] ?? "";
  }

  function take(): string {
    const token = next();

    at += 1;

    return token;
  }

  function takes(token: string): boolean {
    if (next() !== token) {
      return false;
    }

    at += 1;

    return true;
  }

  function expect(token: string): void {
    const taken = take();

    if (taken !== token) {
      throw new Error(`Expected ${token}, but found ${taken === "" ? "the end" : taken}`);
    }
  }

  function until<T>(end: string, read: () => T): T[] {
    const all: T[] = [];

    while (!takes(end)) {
      if (next() === "") {
        throw new Error(`Expected ${end}, but found the end`);
      }

      all.push(read());
    }

    return all;
  }

  return { next, take, takes, expect, until };
}

const constants = new Map<string, Json>([
  ["true", true],
  ["false", false],
  ["null", null],
]);

// A string, a number, or the name of one of an enum's values, as JSON has it.
function constantOf(token: string): Json {
  const constant = constants.get(token);

  if (constant !== undefined) {
    return constant;
  }

  // Its escapes are JSON's.
  if (token.startsWith('"')) {
    return z.string().parse(JSON.parse(token));
  }

  return /^-?\d/u.test(token) ? Number(token) : token;
}

// Each name with its value, up to the token that ends them.
function namedIn(reader: Reader, end: string, read: (reader: Reader) => Value): Argument[] {
  return reader.until(end, () => {
    const name = reader.take();

    reader.expect(":");

    return { name, ...read(reader) };
  });
}

function valueIn(reader: Reader): Value {
  if (reader.takes("$")) {
    const variable = reader.take();

    return { variable, uses: [variable], given: (variables) => variables[variable] };
  }

  if (reader.takes("[")) {
    const items = reader.until("]", () => valueIn(reader));

    return {
      variable: undefined,
      uses: items.flatMap(({ uses }) => uses),
      given: (variables) => items.map(({ given }) => given(variables) ?? null),
    };
  }

  if (reader.takes("{")) {
    const fields = namedIn(reader, "}", valueIn);

    return {
      variable: undefined,
      uses: fields.flatMap(({ uses }) => uses),
      given: (variables) =>
        Object.fromEntries(fields.map(({ name, given }) => [name, given(variables) ?? null])),
    };
  }

  const constant = constantOf(reader.take());

  return { variable: undefined, uses: [], given: () => constant };
}

// What's selected, up to the brace that ends it.
function selectedIn(reader: Reader): Selection[] {
  return reader.until("}", () => {
    if (reader.takes("...")) {
      if (reader.next() !== "on" && reader.next() !== "{") {
        return { kind: "spread", name: reader.take() };
      }

      const on = reader.takes("on") ? reader.take() : undefined;

      reader.expect("{");

      return { kind: "fragment", fragment: { on, selected: selectedIn(reader) } };
    }

    const alias = reader.take();
    const name = reader.takes(":") ? reader.take() : alias;
    const args = reader.takes("(") ? namedIn(reader, ")", valueIn) : [];
    const selected = reader.takes("{") ? selectedIn(reader) : undefined;

    return { kind: "field", field: { alias, name, args, selected } };
  });
}

// A type, as `[Int!]`.
function typeIn(reader: Reader): string {
  const inside = reader.takes("[") ? `[${reader.until("]", () => typeIn(reader)).join("")}]` : "";
  const name = inside === "" ? reader.take() : inside;

  return reader.takes("!") ? `${name}!` : name;
}

// The variables an operation declares, if it does.
function variablesIn(reader: Reader): Document["variables"] {
  const variables = reader.takes("(")
    ? reader.until(")", () => {
        reader.expect("$");

        const name = reader.take();

        reader.expect(":");

        const type = typeIn(reader);
        const usual = reader.takes("=") ? valueIn(reader).given({}) : undefined;

        return [name, { type, usual }] as const;
      })
    : [];

  return new Map(variables);
}

// Reads a document as GraphQL has it, with one operation, or throws where it isn't one.
export function documentIn(text: string): Document {
  const reader = readerOf(text);
  const fragments = new Map<string, Fragment>();
  const operations: Omit<Document, "fragments">[] = [];

  while (reader.next() !== "") {
    const operation = reader.takes("{") ? "{" : reader.take();

    if (operation === "fragment") {
      const name = reader.take();

      reader.expect("on");

      const on = reader.take();

      reader.expect("{");
      fragments.set(name, { on, selected: selectedIn(reader) });
    } else if (operation === "{") {
      operations.push({
        operation: "query",
        name: undefined,
        variables: new Map(),
        selected: selectedIn(reader),
      });
    } else if (operation === "query" || operation === "mutation") {
      const name = /^\w/u.test(reader.next()) ? reader.take() : undefined;
      const variables = variablesIn(reader);

      reader.expect("{");
      operations.push({ operation, name, variables, selected: selectedIn(reader) });
    } else {
      throw new Error(`Expected an operation, but found ${operation}`);
    }
  }

  const [only, ...others] = operations;

  if (only === undefined || others.length > 0) {
    throw new Error("Expected one operation");
  }

  return { ...only, fragments };
}
