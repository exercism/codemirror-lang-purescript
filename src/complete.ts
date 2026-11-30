import {
  Completion,
  CompletionContext,
  CompletionResult,
  CompletionSource,
  completeFromList,
  ifNotIn,
  snippetCompletion as snip,
} from "@codemirror/autocomplete";
import { syntaxTree } from "@codemirror/language";
import { Text } from "@codemirror/state";
import { NodeWeakMap, SyntaxNode } from "@lezer/common";
import { onlyAtCursor } from "./typed-word";

/// Snippets for the constructs people write most often in PureScript.
export const snippets: readonly Completion[] = [
  snip("${name} :: ${Type}\n${name} ${args} = ${}", {
    label: "fun",
    detail: "function with signature",
    type: "keyword",
  }),
  snip("${name} ${args}\n  | ${condition} = ${}\n  | otherwise = ${}", {
    label: "guard",
    detail: "function with guards",
    type: "keyword",
  }),
  snip("case ${expression} of\n  ${pattern} -> ${}", {
    label: "case",
    detail: "expression",
    type: "keyword",
  }),
  snip("if ${condition} then ${} else ${}", {
    label: "if",
    detail: "then else",
    type: "keyword",
  }),
  snip("let\n  ${name} = ${value}\nin ${}", {
    label: "let",
    detail: "in",
    type: "keyword",
  }),
  snip("where\n  ${name} = ${}", {
    label: "where",
    detail: "block",
    type: "keyword",
  }),
  snip("do\n  ${x} <- ${action}\n  ${}", {
    label: "do",
    detail: "block",
    type: "keyword",
  }),
  snip("\\${x} -> ${}", {
    label: "\\",
    detail: "lambda",
    type: "keyword",
  }),
  snip("foldl (\\${acc} ${x} -> ${}) ${initial} ${xs}", {
    label: "foldl",
    detail: "fold with a lambda",
    type: "keyword",
  }),
  snip("data ${Name} = ${Constructor}", {
    label: "data",
    detail: "type definition",
    type: "keyword",
  }),
  snip("newtype ${Name} = ${Name} ${Type}", {
    label: "newtype",
    detail: "definition",
    type: "keyword",
  }),
  snip("type ${Name} = { ${field} :: ${Type} }", {
    label: "type",
    detail: "record synonym",
    type: "keyword",
  }),
  snip("class ${Name} ${a} where\n  ${method} :: ${a} -> ${}", {
    label: "class",
    detail: "definition",
    type: "keyword",
  }),
  snip("instance ${Class} ${Type} where\n  ${method} = ${}", {
    label: "instance",
    detail: "definition",
    type: "keyword",
  }),
  snip("derive instance ${Eq} ${Type}", {
    label: "derive",
    detail: "instance",
    type: "keyword",
  }),
  snip("import ${Data.Map} as ${Map}", {
    label: "import",
    detail: "as",
    type: "keyword",
  }),
  snip("module ${Name} (${exports}) where\n\nimport Prelude\n\n${}", {
    label: "module",
    detail: "header",
    type: "keyword",
  }),
];

const keywords = (
  "module import as hiding where let in do ado case of if then else " +
  "data newtype type class instance derive foreign infix infixl infixr forall"
)
  .split(" ")
  .map((label) => ({ label, type: "keyword" }));

const constants = ["true", "false", "unit"].map((label) => ({ label, type: "constant" }));

// The functions exported by Prelude, and the ones people most often import
// from Data.Array, Data.Foldable, Data.Maybe, Data.String, Data.Tuple,
// Data.Either, Data.Map, Data.Int and Effect.Console.
const functions = [
  // Prelude
  "add", "append", "apply", "bind", "between", "bottom", "clamp", "compare",
  "comparing", "conj", "const", "disj", "discard", "div", "eq", "flap", "flip",
  "gcd", "identity", "join", "lcm", "liftA1", "liftM1", "map", "max", "mempty",
  "min", "mod", "mul", "negate", "not", "notEq", "one", "otherwise", "pure",
  "recip", "show", "sub", "top", "unless", "void", "when", "zero",
  // Data.Array and Data.Foldable
  "all", "any", "catMaybes", "concat", "concatMap", "cons", "drop", "dropWhile",
  "elem", "filter", "find", "findIndex", "foldl", "foldMap", "foldr", "for_",
  "fromFoldable", "group", "head", "index", "init", "insertAt", "intercalate",
  "last", "length", "mapMaybe", "mapWithIndex", "maximum", "minimum", "notElem",
  "nub", "null", "partition", "product", "range", "replicate", "reverse",
  "singleton", "snoc", "sort", "sortBy", "sortWith", "span", "sum", "tail",
  "take", "takeWhile", "toUnfoldable", "traverse", "traverse_", "uncons",
  "unzip", "updateAt", "zip", "zipWith", "sequence", "for", "and", "or",
  // Data.Maybe and Data.Either
  "fromJust", "fromMaybe", "isJust", "isNothing", "maybe", "either", "isLeft",
  "isRight", "hush", "note",
  // Data.String and Data.String.CodeUnits
  "charAt", "contains", "fromCharArray", "indexOf", "joinWith", "replace",
  "replaceAll", "split", "toCharArray", "toLower", "toUpper", "trim",
  // Data.Tuple
  "curry", "fst", "snd", "swap", "uncurry",
  // Data.Map
  "alter", "empty", "insert", "insertWith", "keys", "lookup", "member",
  "unionWith", "update", "values", "delete",
  // Data.Int and Data.Char
  "ceil", "even", "floor", "fromString", "odd", "pow", "quot", "rem", "round",
  "toNumber", "fromCharCode", "toCharCode",
  // Effect.Console
  "log", "logShow",
];

const types = [
  "Array", "Boolean", "Char", "Effect", "Either", "Int", "List", "Map", "Maybe",
  "Number", "Ordering", "Record", "Set", "String", "Tuple", "Type", "Unit",
  "Applicative", "Apply", "Bind", "Bounded", "CommutativeRing", "Eq",
  "EuclideanRing", "Field", "Foldable", "Functor", "HeytingAlgebra", "Monad",
  "Monoid", "Ord", "Ring", "Semigroup", "Semiring", "Show", "Traversable",
].map((label) => ({ label, type: "type" }));

const constructors = [
  "Just", "Nothing", "Left", "Right", "Tuple", "LT", "EQ", "GT", "Nil", "Cons",
  "Pattern", "Replacement",
].map((label) => ({ label, type: "constant" }));

const globals: readonly Completion[] = [
  ...snippets,
  ...keywords,
  ...constants,
  ...[...new Set(functions)].map((label) => ({ label, type: "function" })),
  ...types,
  ...constructors,
];

// Every node here opens a scope: the names it binds are visible inside it and
// nowhere else. A `where` belongs to the binding or alternative above it, so it
// is read as part of that node's scope.
const ScopeNodes = new Set([
  "Module",
  "Bind",
  "LambdaExpression",
  "CaseAlternative",
  "DoExpression",
  "AdoExpression",
  "LetExpression",
  "GuardedEquation",
]);

type Def = (node: SyntaxNode, type: string) => void;

// A pattern is written as an expression, so its variables are the unqualified
// `Variable` nodes in it. In a record pattern, `{ name }` binds `name`, and
// `{ name: n }` binds `n`.
const notPattern = new Set([
  "Callee",
  "Type",
  "LambdaExpression",
  "CaseAlternative",
  "CaseExpression",
  "DoExpression",
  "AdoExpression",
  "LetExpression",
]);

function patternVariables(node: SyntaxNode, def: Def) {
  if (node.name == "Variable") {
    if (!node.firstChild) def(node, "variable");
  } else if (node.name == "FieldBind") {
    const label = node.firstChild;
    const value = label?.nextSibling?.nextSibling;
    if (value) patternVariables(value, def);
    else if (label?.name == "PropertyName") def(label, "variable");
  } else if (!notPattern.has(node.name)) {
    for (let ch = node.firstChild; ch; ch = ch.nextSibling) patternVariables(ch, def);
  }
}

function isRhs(node: SyntaxNode) {
  return (
    node.name == "=" || node.name == "->" || node.name == "GuardedEquation" || node.name == "WhereBlock"
  );
}

// `x <+> y = ...` defines an operator, and the operands are its parameters.
function definesOperator(lhs: SyntaxNode) {
  if (lhs.name != "OperatorExpression") return false;
  for (let ch = lhs.firstChild; ch; ch = ch.nextSibling)
    if (ch.name == "Operator" || ch.name == "BacktickOperator") return true;
  return false;
}

// The name a type declaration introduces is the first constructor in its head,
// after any context. `class Eq a <= Ord a` declares `Ord`, and
// `class (Eq a) => Ord a` does too.
function declaredType(type: SyntaxNode | null): SyntaxNode | null {
  if (!type) return null;
  let found: SyntaxNode | null = null;
  for (let ch = type.firstChild; ch; ch = ch.nextSibling) {
    if (ch.name == "=>") found = null;
    else if (ch.name == "TypeOperator" && ch.to - ch.from == 2) found = null;
    else if (ch.name == "TypeConstructor" && !found) found = ch;
  }
  return found;
}

function recordFields(type: SyntaxNode | null, def: Def) {
  if (!type) return;
  for (const record of type.getChildren("RecordType"))
    for (const field of record.getChildren("FieldDeclaration")) {
      const name = field.getChild("PropertyName");
      if (name) def(name, "property");
    }
}

function gatherTypeDeclaration(node: SyntaxNode, def: Def) {
  const name = declaredType(node.getChild("Type"));
  if (name) def(name, node.name == "ClassDeclaration" ? "class" : "type");
  for (const con of node.getChildren("ConstructorDeclaration")) {
    const type = con.getChild("Type");
    const name = type?.getChild("TypeConstructor");
    if (name) def(name, "constant");
  }
}

// What a node declares into the scope around it. Returning true stops the walk
// going into the node.
const gatherers: { [name: string]: (node: SyntaxNode, def: Def) => boolean } = {
  Bind(node, def) {
    const first = node.firstChild;
    if (first?.name == "DeclName") {
      const hasParams = first.nextSibling && !isRhs(first.nextSibling);
      def(first, hasParams ? "function" : "variable");
    } else if (first && !definesOperator(first)) {
      patternVariables(first, def);
    }
    return true;
  },
  TypeSignature(node, def) {
    const isFunction = !!node.getChild("Type")?.getChild("->");
    for (const n of node.getChildren("DeclName")) def(n, isFunction ? "function" : "variable");
    return true;
  },
  ForeignDeclaration(node, def) {
    const isFunction = !!node.getChild("Type")?.getChild("->");
    const name = node.getChild("DeclName") ?? node.getChild("TypeConstructor");
    if (name) def(name, name.name == "DeclName" ? (isFunction ? "function" : "variable") : "type");
    return true;
  },
  DataDeclaration(node, def) {
    gatherTypeDeclaration(node, def);
    return true;
  },
  NewtypeDeclaration(node, def) {
    gatherTypeDeclaration(node, def);
    return true;
  },
  TypeSynonym(node, def) {
    gatherTypeDeclaration(node, def);
    return true;
  },
  ClassDeclaration(node, def) {
    gatherTypeDeclaration(node, def);
    return false;
  },
  BindStatement(node, def) {
    if (node.firstChild) patternVariables(node.firstChild, def);
    return false;
  },
  ImportDeclaration(node, def) {
    const alias = node.getChild("as")?.nextSibling;
    if (alias?.name == "ModuleName") def(alias, "namespace");
    return true;
  },
  InstanceDeclaration() {
    return true;
  },
};

// The names a scope node binds itself: a function's parameters, a lambda's
// arguments, the variables in a `case` pattern or a pattern guard.
function ownBindings(node: SyntaxNode, def: Def) {
  switch (node.name) {
    case "Bind": {
      const first = node.firstChild;
      if (first?.name == "DeclName") {
        for (let ch = first.nextSibling; ch && !isRhs(ch); ch = ch.nextSibling) patternVariables(ch, def);
      } else if (first && definesOperator(first)) {
        patternVariables(first, def);
      }
      break;
    }
    case "LambdaExpression":
      for (let ch = node.firstChild?.nextSibling; ch && ch.name != "->"; ch = ch.nextSibling)
        patternVariables(ch, def);
      break;
    case "CaseAlternative":
      for (let ch = node.firstChild; ch && !isRhs(ch); ch = ch.nextSibling) patternVariables(ch, def);
      break;
    case "GuardedEquation":
      for (let ch = node.firstChild; ch; ch = ch.nextSibling)
        if (ch.name == "<-" && ch.prevSibling) patternVariables(ch.prevSibling, def);
      break;
  }
}

const cache = new NodeWeakMap<readonly Completion[]>();

function getScope(doc: Text, node: SyntaxNode): readonly Completion[] {
  const cached = cache.get(node);
  if (cached) return cached;
  const completions: Completion[] = [];
  const seen = new Set<string>();
  const def: Def = (n, type) => {
    const label = doc.sliceString(n.from, n.to);
    if (!label || seen.has(label)) return;
    seen.add(label);
    completions.push({ label, type });
  };
  ownBindings(node, def);
  const walk = (parent: SyntaxNode) => {
    for (let ch = parent.firstChild; ch; ch = ch.nextSibling) {
      const gather = gatherers[ch.name];
      if (gather && gather(ch, def)) continue;
      if (!ScopeNodes.has(ch.name)) walk(ch);
    }
  };
  walk(node);
  cache.set(node, completions);
  return completions;
}

const Identifier = /^[\w'\xa1-￿]*$/;

const dontComplete = ["String", "Char", "Number", "LineComment", "BlockComment", "DocComment"];

// True if the word being typed follows a dot, as in `Map.l` or `person.n`.
// Neither asks for a name declared in scope.
function afterDot(context: CompletionContext, from: number) {
  return context.state.sliceDoc(Math.max(0, from - 1), from) == ".";
}

/// Completes the names declared in the file that are in scope at the cursor:
/// top-level functions, types and constructors, parameters, pattern
/// variables, and the bindings of `let`, `where`, `do` and `ado`.
export const localCompletionSource: CompletionSource = (
  context: CompletionContext
): CompletionResult | null => {
  const inner = syntaxTree(context.state).resolveInner(context.pos, -1);
  if (dontComplete.includes(inner.name)) return null;
  const word = context.matchBefore(/[\w'\xa1-￿]+/);
  if (!word && !context.explicit) return null;
  const from = word ? word.from : context.pos;
  if (afterDot(context, from)) return null;
  let options: Completion[] = [];
  for (let pos: SyntaxNode | null = inner; pos; pos = pos.parent)
    if (ScopeNodes.has(pos.name)) options = options.concat(getScope(context.state.doc, pos));
  return { options: options.filter((o) => !onlyAtCursor(context, o.label)), from, validFor: Identifier };
};

/// Completes a field name after `record.`, from the record fields declared
/// and written in the file.
export const fieldCompletionSource: CompletionSource = (
  context: CompletionContext
): CompletionResult | null => {
  const word = context.matchBefore(/[\w'\xa1-￿]*/);
  const from = word ? word.from : context.pos;
  const before = context.state.sliceDoc(Math.max(0, from - 2), from);
  if (before.length < 2 || before[1] != "." || !/[\w')\]}]/.test(before[0])) return null;
  const tree = syntaxTree(context.state);
  if (dontComplete.includes(tree.resolveInner(context.pos, -1).name)) return null;
  const seen = new Set<string>();
  const options: Completion[] = [];
  tree.iterate({
    enter(node) {
      if (node.name != "PropertyName" || (node.from <= context.pos && node.to >= context.pos)) return;
      const label = context.state.sliceDoc(node.from, node.to);
      if (seen.has(label)) return;
      seen.add(label);
      options.push({ label, type: "property" });
    },
  });
  return { options, from, validFor: Identifier };
};

/// Keywords, snippets, and the functions, types and constructors from Prelude
/// and the most common modules. It offers nothing in strings and comments, or
/// after a dot.
export const purescriptCompletion: CompletionSource = ifNotIn(dontComplete, (context) => {
  const word = context.matchBefore(/[\w'\xa1-￿]+/);
  if (word && afterDot(context, word.from)) return null;
  if (!word && context.matchBefore(/\.$/)) return null;
  return completeFromList(globals)(context);
});
