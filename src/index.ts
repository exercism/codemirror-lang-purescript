import { parser } from "./syntax.grammar";
import {
  LRLanguage,
  LanguageSupport,
  foldNodeProp,
  indentService,
  syntaxTree,
} from "@codemirror/language";
import { styleTags, tags as t } from "@lezer/highlight";
import { EditorState } from "@codemirror/state";
import { SyntaxNode } from "@lezer/common";
import {
  fieldCompletionSource,
  localCompletionSource,
  purescriptCompletion,
  snippets,
} from "./complete";

// Folding a block keeps its first line in view, which is the line that says
// what was folded away.
function foldBody(node: SyntaxNode, state: EditorState) {
  const line = state.doc.lineAt(node.from);
  return node.to > line.to ? { from: line.to, to: node.to } : null;
}

// The tree can't say where a new line belongs, because a block ends at its last
// token and the new line is past that. So the line above decides. If it opens a
// block or leaves an expression unfinished, the new line is indented one step
// further. Otherwise the new line keeps the same indentation.
const opensBlock = /(^|[^\w'])(do|ado|where|of|let)$/;
const continuesLine = /(=|->|<-|=>|\$|#|\||,|\(|\[|\{|`|::|\bif|\bthen|\belse|\bcase)$/;
const wantsIndent = /^\s*(where|then|else)\b/;

const indentPurescript = indentService.of((context, pos) => {
  const inside = syntaxTree(context.state).resolveInner(pos, -1).name;
  if (inside == "BlockComment" || inside == "DocComment") return null;

  let line = context.lineAt(pos, -1);
  while (!/\S/.test(line.text) && line.from > 0) line = context.lineAt(line.from - 1, -1);
  if (!/\S/.test(line.text)) return 0;

  const code = line.text.replace(/\s*--(\s.*|-*)$/, "").trimEnd();
  const base = context.lineIndent(line.from);
  if (opensBlock.test(code) || continuesLine.test(code)) return base + context.unit;
  if (wantsIndent.test(context.state.doc.sliceString(pos, pos + 20))) return base + context.unit;
  return base;
});

export const purescriptLanguage = LRLanguage.define({
  name: "purescript",
  parser: parser.configure({
    props: [
      
      foldNodeProp.add({
        "WhereBlock DoExpression AdoExpression CaseExpression LetExpression LetStatement": foldBody,
        "DataDeclaration ClassDeclaration InstanceDeclaration Bind ExportList": foldBody,
        "Record RecordType BlockComment DocComment": foldBody,
      }),
      styleTags({
        "module import": t.moduleKeyword,
        "data newtype type class instance derive foreign": t.definitionKeyword,
        "where let in of": t.definitionKeyword,
        "case if then else do ado": t.controlKeyword,
        "infix infixl infixr as hiding kind forall": t.keyword,
        Boolean: t.bool,
        Number: t.number,
        String: t.string,
        Char: t.character,
        Wildcard: t.atom,
        "Hole/Variable": t.special(t.variableName),
        "?": t.special(t.variableName),
        LineComment: t.lineComment,
        BlockComment: t.blockComment,
        DocComment: t.docComment,
        Qualifier: t.namespace,
        OperatorQualifier: t.namespace,
        ModuleName: t.namespace,
        "ModuleName/Qualifier": t.namespace,
        DeclName: t.definition(t.variableName),
        "Bind/DeclName": t.definition(t.function(t.variableName)),
        PropertyName: t.propertyName,
        "FieldDeclaration/PropertyName": t.definition(t.propertyName),
        "Callee/Variable": t.function(t.variableName),
        Variable: t.variableName,
        Constructor: t.className,
        TypeConstructor: t.typeName,
        TypeVariable: t.typeName,
        "Operator ConstructorOperator BacktickOperator": t.operator,
        "TypeOperator TypeConstructorOperator": t.typeOperator,
        "= <-": t.definitionOperator,
        ":: -> =>": t.typeOperator,
        '| @ \\ ":"': t.operator,
        fieldDot: t.derefOperator,
        "` ,": t.separator,
        "( )": t.paren,
        "[ ]": t.squareBracket,
        "{ }": t.brace,
      }),
    ],
  }),
  languageData: {
    commentTokens: { line: "--", block: { open: "{-", close: "-}" } },
    closeBrackets: { brackets: ["(", "[", "{", '"'] },
    indentOnInput: /^\s*(where|in|then|else|of)$/,
  },
});

/// PureScript language support, with completion for keywords, snippets,
/// common library names, record fields and the names declared in the file.
export function purescript() {
  return new LanguageSupport(purescriptLanguage, [
    indentPurescript,
    purescriptLanguage.data.of({ autocomplete: purescriptCompletion }),
    purescriptLanguage.data.of({ autocomplete: localCompletionSource }),
    purescriptLanguage.data.of({ autocomplete: fieldCompletionSource }),
  ]);
}

export { parser, localCompletionSource, fieldCompletionSource, purescriptCompletion, snippets };
