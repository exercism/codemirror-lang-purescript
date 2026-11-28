// The external tokenizers and the layout tracker for the PureScript grammar.
// They are adapted from the Haskell grammar at
// https://codeberg.org/reeven/codemirror-lang-haskell (MIT, by CodinCod).
import { ContextTracker, ExternalTokenizer, InputStream, Stack } from "@lezer/lr";
import {
  LineComment,
  BlockComment,
  DocComment,
  blockOpen,
  blockEnd,
  blockSep,
  fieldDot,
  PropertyName,
  recordBrace,
  Qualifier,
  OperatorQualifier,
  DeclName,
  closeParen,
  closeBracket,
  closeBrace,
  comma,
  _in,
  then,
  _else,
  of,
  where,
  module as moduleKeyword,
} from "./syntax.grammar.terms";

const enum Ch {
  EOF = -1,
  Tab = 9,
  Newline = 10,
  VerticalTab = 11,
  FormFeed = 12,
  Return = 13,
  Space = 32,
  Bang = 33,
  Quote = 34,
  Hash = 35,
  Dollar = 36,
  Percent = 37,
  Ampersand = 38,
  Apostrophe = 39,
  ParenL = 40,
  ParenR = 41,
  Star = 42,
  Plus = 43,
  Comma = 44,
  Minus = 45,
  Dot = 46,
  Slash = 47,
  Zero = 48,
  Nine = 57,
  Colon = 58,
  Less = 60,
  Equals = 61,
  Greater = 62,
  Question = 63,
  At = 64,
  UpperA = 65,
  UpperZ = 90,
  BracketL = 91,
  Backslash = 92,
  BracketR = 93,
  Caret = 94,
  Underscore = 95,
  Backtick = 96,
  LowerA = 97,
  LowerZ = 122,
  BraceL = 123,
  Pipe = 124,
  BraceR = 125,
  Tilde = 126,
  Latin1 = 161,
  ArrowsFrom = 0x2190,
  Colons = 0x2237,
  OperatorsTo = 0x22ff,
  LettersAgain = 0x2460,
}

// How far back a line is read to find its indentation. A line indented
// further than this is read as a continuation, which is the harmless answer.
const maxIndentation = 400;

function isSpace(ch: number) {
  return (
    ch == Ch.Space ||
    ch == Ch.Tab ||
    ch == Ch.Newline ||
    ch == Ch.Return ||
    ch == Ch.FormFeed ||
    ch == Ch.VerticalTab
  );
}

function isDigit(ch: number) {
  return ch >= Ch.Zero && ch <= Ch.Nine;
}

function isUpper(ch: number) {
  return ch >= Ch.UpperA && ch <= Ch.UpperZ;
}

// Everything above Latin-1 that the grammar doesn't read as an operator counts
// as a lowercase letter, which is close enough to read the names people write.
function isLower(ch: number) {
  return (
    (ch >= Ch.LowerA && ch <= Ch.LowerZ) ||
    ch == Ch.Underscore ||
    (ch >= Ch.Latin1 && ch < Ch.ArrowsFrom) ||
    ch >= Ch.LettersAgain
  );
}

function isIdentifierStart(ch: number) {
  return isLower(ch) || isUpper(ch);
}

function isIdentifierChar(ch: number) {
  return isIdentifierStart(ch) || isDigit(ch) || ch == Ch.Apostrophe;
}

function isSymbol(ch: number) {
  switch (ch) {
    case Ch.Bang:
    case Ch.Hash:
    case Ch.Dollar:
    case Ch.Percent:
    case Ch.Ampersand:
    case Ch.Star:
    case Ch.Plus:
    case Ch.Dot:
    case Ch.Slash:
    case Ch.Less:
    case Ch.Equals:
    case Ch.Greater:
    case Ch.Question:
    case Ch.At:
    case Ch.Backslash:
    case Ch.Caret:
    case Ch.Pipe:
    case Ch.Minus:
    case Ch.Tilde:
    case Ch.Colon:
      return true;
    default:
      return ch >= Ch.ArrowsFrom && ch <= Ch.OperatorsTo;
  }
}

// The word that starts `offset` characters ahead, or "" if no word starts there.
function wordAt(input: InputStream, offset: number) {
  let word = "";
  for (let pos = offset; isIdentifierChar(input.peek(pos)); pos++) {
    word += String.fromCharCode(input.peek(pos));
  }
  return word;
}

// A line comment is two or more dashes with no other symbol after them, so
// `-->` stays an operator.
function startsComment(input: InputStream, offset = 0) {
  const next = input.peek(offset);
  if (next == Ch.BraceL) return input.peek(offset + 1) == Ch.Minus;
  if (next != Ch.Minus || input.peek(offset + 1) != Ch.Minus) return false;
  let pos = offset + 2;
  while (input.peek(pos) == Ch.Minus) pos++;
  return !isSymbol(input.peek(pos));
}

// The position after any whitespace and comments that start at `pos`.
function skipSpace(input: InputStream, pos: number) {
  for (;;) {
    const ch = input.peek(pos);
    if (isSpace(ch)) pos++;
    else if (ch == Ch.Minus && startsComment(input, pos)) {
      while (input.peek(pos) != Ch.Newline && input.peek(pos) != Ch.EOF) pos++;
    } else return pos;
  }
}

// ── Comments ──────────────────────────────────────────────────────────────────

/// Block comments nest here, so `{- {- -} -}` is one comment. A comment that
/// starts with `|`, such as `-- | Adds one`, is documentation.
export const comments = new ExternalTokenizer((input: InputStream) => {
  if (input.next == Ch.Minus) {
    if (!startsComment(input)) return;
    let pos = 2;
    while (input.peek(pos) == Ch.Minus) pos++;
    let doc = false;
    for (let scan = pos; ; scan++) {
      const ch = input.peek(scan);
      if (ch == Ch.Space || ch == Ch.Tab) continue;
      doc = ch == Ch.Pipe;
      break;
    }
    while (input.peek(pos) != Ch.Newline && input.peek(pos) != Ch.EOF) pos++;
    input.acceptToken(doc ? DocComment : LineComment, pos);
    return;
  }

  if (input.next != Ch.BraceL || input.peek(1) != Ch.Minus) return;
  const doc = input.peek(2) == Ch.Pipe;
  let depth = 0;
  for (let pos = 0; ; pos++) {
    const ch = input.peek(pos);
    if (ch == Ch.EOF) {
      input.acceptToken(doc ? DocComment : BlockComment, pos);
      return;
    }
    if (ch == Ch.BraceL && input.peek(pos + 1) == Ch.Minus) {
      depth++;
      pos++;
    } else if (ch == Ch.Minus && input.peek(pos + 1) == Ch.BraceR) {
      depth--;
      pos++;
      if (!depth) {
        input.acceptToken(doc ? DocComment : BlockComment, pos + 1);
        return;
      }
    }
  }
});

// ── Layout ────────────────────────────────────────────────────────────────────

/// One open block, and the column its items line up on.
class Layout {
  readonly hash: number;

  constructor(readonly parent: Layout | null, readonly column: number) {
    this.hash = (parent ? parent.hash * 31 : 0) + column;
  }
}

// Nothing is open yet, and a block may open at any column, including the first.
const noLayout = new Layout(null, -1);

// The column a position stands in, and whether only whitespace stands in front
// of it on its line. Tabs advance to the next multiple of eight.
function lineInfo(input: InputStream) {
  const before: number[] = [];
  for (let offset = -1; offset > -maxIndentation; offset--) {
    const ch = input.peek(offset);
    if (ch == Ch.EOF || ch == Ch.Newline || ch == Ch.Return) break;
    before.push(ch);
  }
  let column = 0,
    firstOnLine = true;
  for (let pos = before.length - 1; pos >= 0; pos--) {
    const ch = before[pos];
    if (ch == Ch.Tab) column += 8 - (column % 8);
    else column++;
    if (!isSpace(ch)) firstOnLine = false;
  }
  return { column, firstOnLine };
}

// A block also ends where the parser would otherwise fail, which is what ends
// the block in `let x = 1 in x` on one line. These are the tokens that often
// stand right after a block, so the tokenizer asks the parser about them.
function closesBlock(input: InputStream, stack: Stack) {
  switch (input.next) {
    case Ch.ParenR:
      return !stack.canShift(closeParen);
    case Ch.BracketR:
      return !stack.canShift(closeBracket);
    case Ch.BraceR:
      return !stack.canShift(closeBrace);
    case Ch.Comma:
      return !stack.canShift(comma);
  }
  if (!isIdentifierStart(input.next)) return false;
  switch (wordAt(input, 0)) {
    case "in":
      return !stack.canShift(_in);
    case "then":
      return !stack.canShift(then);
    case "else":
      return !stack.canShift(_else);
    case "of":
      return !stack.canShift(of);
    case "where":
      return !stack.canShift(where);
    default:
      return false;
  }
}

/// The braces and semicolons that PureScript leaves out. A block opens at the
/// column of the first token after `where`, `do`, `ado`, `let` or `of`. An
/// item starts wherever a line begins at exactly that column. The block ends
/// at the first token to the left of that column, where the parser would
/// fail, or at the end of the file.
///
/// If a block's first token stands no further right than the block around it,
/// the block is empty and closes where it opened.
export const layout = new ExternalTokenizer(
  (input: InputStream, stack: Stack) => {
    const cx: Layout = stack.context;
    const open = cx.parent != null;

    if (input.next == Ch.EOF) {
      if (stack.canShift(blockOpen)) input.acceptToken(blockOpen);
      else if (open && stack.canShift(blockEnd)) input.acceptToken(blockEnd);
      return;
    }

    // The grammar skips whitespace and comments, so layout is decided in front
    // of the tokens that are left.
    if (isSpace(input.next) || startsComment(input)) return;

    // The body of a module may open at the first token of the file, which is
    // also where its header may stand. If there is a header, it wins.
    if (stack.canShift(blockOpen)) {
      if (stack.canShift(moduleKeyword) && wordAt(input, 0) == "module") return;
      input.acceptToken(blockOpen);
      return;
    }

    if (!open) return;

    if (cx.column <= (cx.parent as Layout).column && stack.canShift(blockEnd)) {
      input.acceptToken(blockEnd);
      return;
    }

    const { column, firstOnLine } = lineInfo(input);
    // An `else` at the start of an item continues an instance chain or an
    // `if` in a `do` block, so it starts a new item and closes nothing.
    const startsItem = firstOnLine && column == cx.column && wordAt(input, 0) == "else";

    if (!startsItem && closesBlock(input, stack) && stack.canShift(blockEnd)) {
      input.acceptToken(blockEnd);
      return;
    }

    if (!firstOnLine) return;
    // No item in a block starts with `where`, so a `where` at the block's own
    // column belongs to whatever the block is inside.
    const closing = column < cx.column || (column == cx.column && wordAt(input, 0) == "where");
    if (closing && stack.canShift(blockEnd)) input.acceptToken(blockEnd);
    else if (column == cx.column && stack.canShift(blockSep)) input.acceptToken(blockSep);
  },
  { contextual: true }
);

/// The stack of open blocks. Each block remembers the column it opened on.
export const trackLayout = new ContextTracker<Layout>({
  start: noLayout,
  shift(context, term, stack, input) {
    if (term == blockOpen) return new Layout(context, lineInfo(input).column);
    if (term == blockEnd) return context.parent ?? context;
    return context;
  },
  hash: (context) => context.hash,
});

// ── Records ───────────────────────────────────────────────────────────────────

// The position after the label that starts at `pos`, or -1 if no label starts
// there. A label is a name or a string.
function labelEnd(input: InputStream, pos: number) {
  if (input.peek(pos) == Ch.Quote) {
    for (pos++; ; pos++) {
      const ch = input.peek(pos);
      if (ch == Ch.EOF || ch == Ch.Newline) return -1;
      if (ch == Ch.Backslash) pos++;
      else if (ch == Ch.Quote) return pos + 1;
    }
  }
  if (!isIdentifierStart(input.peek(pos))) return -1;
  while (isIdentifierChar(input.peek(pos))) pos++;
  return pos;
}

/// Three tokens that records need.
///
/// A dot with no space either side, as in `person.name` or `_.name`, reads a
/// field. PureScript has no `.` operator, so a dot in that position means
/// nothing else.
///
/// A field's name is read here as well, because a label may be any word,
/// including a keyword such as `type`.
///
/// A brace straight after a value opens a record update if its first field is
/// followed by `=`, as in `p { x = 1 }`. Otherwise the brace opens a record
/// literal, as in `f { x: 1 }`.
export const fields = new ExternalTokenizer((input: InputStream, stack: Stack) => {
  const next = input.next;
  if (next == Ch.Dot) {
    const before = input.peek(-1);
    const after = input.peek(1);
    const joined =
      isIdentifierChar(before) ||
      before == Ch.ParenR ||
      before == Ch.BracketR ||
      before == Ch.BraceR ||
      before == Ch.Quote;
    if (joined && (isIdentifierStart(after) || after == Ch.Quote) && stack.canShift(fieldDot))
      input.acceptToken(fieldDot, 1);
    return;
  }

  if (next == Ch.BraceL) {
    if (!stack.canShift(recordBrace)) return;
    const end = labelEnd(input, skipSpace(input, 1));
    if (end < 0) return;
    const after = skipSpace(input, end);
    const ch = input.peek(after);
    if ((ch == Ch.Equals && !isSymbol(input.peek(after + 1))) || ch == Ch.BraceL)
      input.acceptToken(recordBrace, 1);
    return;
  }

  if (isIdentifierStart(next) && stack.canShift(PropertyName)) {
    let pos = 0;
    while (isIdentifierChar(input.peek(pos))) pos++;
    input.acceptToken(PropertyName, pos);
  }
});

// ── Names ─────────────────────────────────────────────────────────────────────

/// The module a name is read out of. `Data.Map.insert` is one name in three
/// parts, so the module part is read here and handed over as its own token.
export const qualifiers = new ExternalTokenizer((input: InputStream, stack: Stack) => {
  if (!isUpper(input.next)) return;
  let pos = 0,
    end = 0,
    operator = false;
  for (;;) {
    if (!isUpper(input.peek(pos))) break;
    while (isIdentifierChar(input.peek(pos))) pos++;
    if (input.peek(pos) != Ch.Dot) break;
    const after = input.peek(pos + 1);
    if (!isIdentifierStart(after) && !isSymbol(after)) break;
    pos++;
    end = pos;
    operator = isSymbol(after);
  }
  if (!end) return;
  // `f M.x` applies a function and `f M.+ y` doesn't, so the tokenizer decides
  // here whether an operator follows.
  const term = operator ? OperatorQualifier : Qualifier;
  if (stack.canShift(term)) input.acceptToken(term, end);
});

const reserved = new Set([
  "ado",
  "case",
  "class",
  "data",
  "derive",
  "do",
  "else",
  "false",
  "forall",
  "foreign",
  "if",
  "import",
  "in",
  "infix",
  "infixl",
  "infixr",
  "instance",
  "let",
  "module",
  "newtype",
  "of",
  "then",
  "true",
  "type",
  "where",
  "_",
]);

/// The name a declaration declares. `f x = x` declares `f`, and so does
/// `f :: Int -> Int`, but `x <+> y = ...` declares the operator between the two
/// names. The tokenizer looks one token ahead to decide.
///
/// If an operator follows the name, the name isn't the one being declared,
/// unless the operator is `::`, `=` or `|`. A backtick after the name means an
/// infix function is being declared. Anything else after the name, including
/// another name, a literal, a bracket and a comma, leaves the name a
/// declaration.
export const declNames = new ExternalTokenizer((input: InputStream, stack: Stack) => {
  if (!isLower(input.next) || !stack.canShift(DeclName)) return;
  let pos = 0;
  while (isIdentifierChar(input.peek(pos))) pos++;
  if (reserved.has(wordAt(input, 0))) return;

  const scan = skipSpace(input, pos);
  const next = input.peek(scan);
  if (next == Ch.Backtick) return;
  // `person.name = ...` isn't valid, but `x.y` in a pattern is never a
  // declaration either.
  if (next == Ch.Dot && scan == pos) return;
  if (isSymbol(next)) {
    const second = input.peek(scan + 1),
      third = input.peek(scan + 2);
    const signature =
      (next == Ch.Colon && second == Ch.Colon && !isSymbol(third)) ||
      (next == Ch.Colons && !isSymbol(second));
    const body = (next == Ch.Equals || next == Ch.Pipe) && !isSymbol(second);
    if (!signature && !body) return;
  }
  input.acceptToken(DeclName, pos);
});
