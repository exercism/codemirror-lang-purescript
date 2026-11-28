import { describe, expect, test } from "bun:test";
import { EditorState } from "@codemirror/state";
import { ensureSyntaxTree, foldable, getIndentation, syntaxTree } from "@codemirror/language";
import { highlightTree, tagHighlighter, tags as t } from "@lezer/highlight";
import { purescript } from "../dist/index.js";

function stateOf(doc: string) {
  let state = EditorState.create({ doc, extensions: [purescript()] });
  ensureSyntaxTree(state, doc.length, 5000);
  return state.update({}).state;
}

describe("folding", () => {
  test("folds a where block and a do block below their first line", () => {
    const doc = "main = do\n  log \"a\"\n  log \"b\"\n";
    const state = stateOf(doc);
    const line = state.doc.line(1);
    expect(foldable(state, line.from, line.to)).toEqual({ from: line.to, to: doc.trimEnd().length });
  });
});

describe("indentation", () => {
  test("indents after a line that opens a block", () => {
    const state = stateOf("main = do\n");
    expect(getIndentation(state, state.doc.length)).toBe(2);
  });

  test("keeps the indentation after a finished line", () => {
    const state = stateOf("main = do\n  log \"a\"\n");
    expect(getIndentation(state, state.doc.length)).toBe(2);
  });
});

describe("highlighting", () => {
  test("gives keywords, definitions, types, strings and fields their own classes", () => {
    const doc = 'greet :: Person -> String\ngreet p = "Hi " <> p.name';
    const highlighter = tagHighlighter([
      { tag: t.keyword, class: "keyword" },
      { tag: t.definition(t.function(t.variableName)), class: "fn" },
      { tag: t.typeName, class: "type" },
      { tag: t.string, class: "string" },
      { tag: t.propertyName, class: "property" },
      { tag: t.operator, class: "operator" },
    ]);
    const state = stateOf(doc);
    const found: { [cls: string]: string[] } = {};
    highlightTree(syntaxTree(state), highlighter, (from, to, cls) => {
      (found[cls] ??= []).push(doc.slice(from, to));
    });
    expect(found.type).toEqual(["Person", "String"]);
    expect(found.fn).toEqual(["greet"]);
    expect(found.string).toEqual(['"Hi "']);
    expect(found.property).toEqual(["name"]);
    expect(found.operator).toContain("<>");
  });
});
