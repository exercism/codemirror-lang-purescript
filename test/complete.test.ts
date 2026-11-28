import { describe, expect, test } from "bun:test";
import { EditorState } from "@codemirror/state";
import { CompletionContext, CompletionResult, CompletionSource } from "@codemirror/autocomplete";
import { ensureSyntaxTree } from "@codemirror/language";
import {
  fieldCompletionSource,
  localCompletionSource,
  purescript,
  purescriptCompletion,
} from "../dist/index.js";

// `§` marks the cursor. `EditorState.create` only parses for a short time, so
// the parse is finished here before the completion reads the tree.
function stateAt(doc: string) {
  const pos = doc.indexOf("§");
  const text = doc.slice(0, pos) + doc.slice(pos + 1);
  let state = EditorState.create({ doc: text, extensions: [purescript()] });
  ensureSyntaxTree(state, text.length, 5000);
  state = state.update({}).state;
  return { state, pos };
}

function labels(source: CompletionSource, doc: string, explicit = false): string[] {
  const { state, pos } = stateAt(doc);
  const result = source(new CompletionContext(state, pos, explicit)) as CompletionResult | null;
  return result ? result.options.map((o) => o.label) : [];
}

const program = `module Main where

import Prelude
import Data.Map as Map

type Person = { name :: String, age :: Int }

data Shape = Circle Number | Square Number

total :: Array Int -> Int
total xs = go 0 xs
  where
    go acc ys = §
`;

describe("local names", () => {
  test("offers top-level declarations, parameters and where bindings", () => {
    const options = labels(localCompletionSource, program.replace("§", "a§"));
    for (const name of ["total", "xs", "go", "acc", "ys", "Person", "Shape", "Circle", "Square", "Map"])
      expect(options).toContain(name);
  });

  test("keeps parameters inside their own function", () => {
    const doc = `f x = x\ng y = §`;
    const options = labels(localCompletionSource, doc.replace("§", "z§"));
    expect(options).toContain("y");
    expect(options).toContain("f");
    expect(options).not.toContain("x");
  });

  test("offers lambda arguments inside the lambda only", () => {
    const inside = labels(localCompletionSource, `f = map (\\item -> i§) xs`);
    expect(inside).toContain("item");
    const outside = labels(localCompletionSource, `f = map (\\item -> item) i§`);
    expect(outside).not.toContain("item");
  });

  test("offers do bindings and let bindings", () => {
    const doc = `main = do\n  line <- readLine\n  let count = 1\n  l§`;
    const options = labels(localCompletionSource, doc);
    expect(options).toContain("line");
    expect(options).toContain("count");
  });

  test("offers case pattern variables in their alternative", () => {
    const doc = `f m = case m of\n  Just value -> v§\n  Nothing -> 0`;
    expect(labels(localCompletionSource, doc)).toContain("value");
  });

  test("offers names bound by record patterns", () => {
    const doc = `area { width, height: h } = w§`;
    const options = labels(localCompletionSource, doc);
    expect(options).toContain("width");
    expect(options).toContain("h");
    expect(options).not.toContain("height");
  });

  test("offers class methods and foreign imports", () => {
    const doc = `class Greet a where\n  greet :: a -> String\nforeign import now :: Effect Number\nf = g§`;
    const options = labels(localCompletionSource, doc);
    expect(options).toContain("greet");
    expect(options).toContain("now");
    expect(options).toContain("Greet");
  });

  test("offers nothing in strings and comments", () => {
    expect(labels(localCompletionSource, `f x = "x§"`)).toEqual([]);
    expect(labels(localCompletionSource, `f x = x -- x§`)).toEqual([]);
  });

  test("offers nothing after a module qualifier", () => {
    expect(labels(localCompletionSource, `f xs = Map.l§`)).toEqual([]);
  });
});

describe("fields", () => {
  test("offers declared record fields after a dot", () => {
    const doc = `type Person = { name :: String, age :: Int }\nf p = p.§`;
    const options = labels(fieldCompletionSource, doc);
    expect(options).toContain("name");
    expect(options).toContain("age");
  });

  test("offers nothing away from a dot", () => {
    expect(labels(fieldCompletionSource, `type P = { name :: String }\nf p = n§`)).toEqual([]);
  });
});

describe("keywords, library names and snippets", () => {
  test("offers keywords, Prelude names and types", () => {
    const options = labels(purescriptCompletion, `f = §`, true);
    for (const name of ["case", "ado", "derive", "map", "show", "foldl", "fromMaybe", "Maybe", "Just", "fun"])
      expect(options).toContain(name);
  });

  test("offers nothing in strings or after a dot", () => {
    expect(labels(purescriptCompletion, `f = "ma§"`, true)).toEqual([]);
    expect(labels(purescriptCompletion, `f p = p.na§`, true)).toEqual([]);
  });
});
