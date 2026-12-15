/*
 * Parses source into expression trees without evaluating it.
 * parseStatement() reads an assignment or expression; parseGraphExpression() turns
 * an equation into left minus right and accepts superscript squares.
 * Parser constructor() stores tokens; current/peek() inspect them; take() advances;
 * at() checks a symbol; expect() consumes a required symbol; finish() rejects leftovers.
 * expression() joins comparisons with &&; sum() parses sums; product() handles explicit/implicit multiplication and
 * division; unary() parses signs and logical negation; power() parses right-associative exponentiation;
 * member() parses coordinate access and indexing; primary() reads literals, lists,
 * names, calls, groups, and point pairs, retaining Graph equations and diagnostics.
 */
import { errors, errorDiagnostic, type Diagnostic } from '../errors'
import { tokenize, type Token } from './tokens'
import { canonicalFunction } from './preferences'
import { assignmentTargets } from './names'

export type Expression =
  | { kind: 'number'; value: number }
  | { kind: 'string'; value: string }
  | { kind: 'variable'; name: string }
  | { kind: 'unary'; operator: string; operand: Expression }
  | { kind: 'binary'; operator: string; left: Expression; right: Expression; implicit?: true }
  | { kind: 'call'; name: string; arguments: Expression[]; graphExpression?: Expression; graphError?: Diagnostic; conditionExpression?: Expression; conditionError?: Diagnostic }
  | { kind: 'point'; x: Expression; y: Expression }
  | { kind: 'member'; object: Expression; name: string }
  | { kind: 'list'; items: Expression[] }
  | { kind: 'index'; object: Expression; index: Expression }

export interface Statement { name?: string; names?: string[]; expression: Expression }

// Read assignment targets even when the expression is incomplete or invalid.
export function assignmentNames(source: string): string[] {
  const prefix = source.match(assignmentTargets)?.[1]
  return prefix?.split(',').map(name => name.trim()) ?? []
}

export function parseStatement(source: string): Statement {
  const parser = new Parser(tokenize(source))
  let name: string | undefined
  let names: string[] | undefined
  if (parser.current.kind === 'name' && ['=', ','].includes(parser.peek().text)) {
    const targets = [parser.take().text]
    while (parser.at(',')) {
      parser.take()
      if (parser.current.kind !== 'name') throw errors.expectedAssignmentName(parser.current.column)
      targets.push(parser.take().text)
    }
    parser.expect('=')
    if (targets.length === 1) name = targets[0]
    else names = targets
  }
  const expression = parser.expression()
  parser.finish()
  return { name, ...(names ? { names } : {}), expression }
}

// Parse conditions without accepting assignment syntax.
export function parseCondition(source: string, { allowSingleEquals = false } = {}): Expression {
  const tokens = tokenize(source)
  if (allowSingleEquals) {
    for (const token of tokens) {
      if (token.kind === 'symbol' && token.text === '=') token.text = '=='
    }
  }
  const parser = new Parser(tokens)
  const expression = parser.expression()
  parser.finish()
  return expression
}

export function parseGraphExpression(source: string): Expression {
  const parser = new Parser(tokenize(source.replaceAll('²', '^2')))
  const left = parser.sum()
  parser.expect('=')
  const right = parser.sum()
  parser.finish()
  return { kind: 'binary', operator: '-', left, right }
}

class Parser {
  private index = 0
  private absoluteDepth = 0
  private readonly tokens: Token[]

  constructor(tokens: Token[]) { this.tokens = tokens }

  get current(): Token { return this.tokens[this.index] }
  peek(): Token { return this.tokens[this.index + 1] }
  take(): Token { return this.tokens[this.index++] }
  at(text: string): boolean { return this.current.kind === 'symbol' && this.current.text === text }

  expect(text: string) {
    if (!this.at(text)) throw errors.expectedToken(text, this.current.column)
    this.take()
  }

  finish() {
    if (this.current.kind !== 'end') throw errors.unexpectedToken(this.current.text, this.current.column)
  }

  expression(): Expression {
    let left = this.comparison()
    while (this.at('&&')) {
      left = { kind: 'binary', operator: this.take().text, left, right: this.comparison() }
    }
    return left
  }

  private comparison(): Expression {
    let left = this.sum()
    let condition: Expression | undefined
    if (this.at('=')) throw errors.expectedToken('==', this.current.column)
    while (['==', '!=', '<', '<=', '>', '>='].some(operator => this.at(operator))) {
      const operator = this.take().text, right = this.sum()
      const comparison: Expression = { kind: 'binary', operator, left, right }
      condition = condition ? { kind: 'binary', operator: '&&', left: condition, right: comparison } : comparison
      left = right
    }
    return condition ?? left
  }

  sum(): Expression {
    let left = this.product()
    while (this.at('+') || this.at('-')) {
      const operator = this.take().text
      left = { kind: 'binary', operator, left, right: this.product() }
    }
    return left
  }

  private product(): Expression {
    let left = this.unary()
    while (true) {
      const explicit = this.at('*') || this.at('/')
      const implicit = this.current.kind === 'name' || this.at('(') || this.at('|') && !this.absoluteDepth
      if (!explicit && !implicit) return left
      const operator = explicit ? this.take().text : '*'
      left = { kind: 'binary', operator, left, right: this.unary(), ...(!explicit ? { implicit: true as const } : {}) }
    }
  }

  private unary(): Expression {
    if (this.at('+') || this.at('-') || this.at('!')) {
      return { kind: 'unary', operator: this.take().text, operand: this.unary() }
    }
    return this.power()
  }

  private power(): Expression {
    const left = this.member()
    if (!this.at('^')) return left
    this.take()
    // Recursing through unary makes powers right-associative and permits 2^-3.
    return { kind: 'binary', operator: '^', left, right: this.unary() }
  }

  private member(): Expression {
    let object = this.primary()
    while (this.at('.') || this.at('[')) {
      if (this.at('[')) {
        this.take()
        const index = this.expression()
        this.expect(']')
        object = { kind: 'index', object, index }
      } else {
        this.take()
        if (this.current.kind !== 'name') throw errors.expectedCoordinateName(this.current.column)
        object = { kind: 'member', object, name: this.take().text }
      }
    }
    return object
  }

  private primary(): Expression {
    const token = this.take()
    if (token.kind === 'number') return { kind: 'number', value: Number(token.text) }
    if (token.kind === 'string') return { kind: 'string', value: token.text }
    if (token.text === '|') {
      this.absoluteDepth++
      const operand = this.expression()
      this.expect('|')
      this.absoluteDepth--
      return { kind: 'call', name: 'abs', arguments: [operand] }
    }
    if (token.text === '[') {
      const items: Expression[] = []
      if (!this.at(']')) {
        items.push(this.expression())
        while (this.at(',')) { this.take(); items.push(this.expression()) }
      }
      this.expect(']')
      return { kind: 'list', items }
    }
    if (token.kind === 'name') {
      if (!this.at('(')) return { kind: 'variable', name: token.text }
      this.take()
      const args: Expression[] = []
      if (!this.at(')')) {
        args.push(this.expression())
        while (this.at(',')) { this.take(); args.push(this.expression()) }
      }
      this.expect(')')
      const call: Extract<Expression, { kind: 'call' }> = { kind: 'call', name: canonicalFunction(token.text), arguments: args }
      if (call.name === 'Graph' && args.length === 1 && args[0].kind === 'string') {
        try { call.graphExpression = parseGraphExpression(args[0].value) }
        catch (error) { call.graphError = errorDiagnostic(error) }
      }
      if (call.name === 'Restrict' && args[1]?.kind === 'string') {
        try {
          const condition = new Parser(tokenize(args[1].value))
          call.conditionExpression = condition.expression()
          condition.finish()
        } catch (error) { call.conditionError = errorDiagnostic(error) }
      }
      return call
    }
    if (token.text === '(') {
      const expression = this.expression()
      if (this.at(',')) {
        this.take()
        const y = this.expression()
        this.expect(')')
        return { kind: 'point', x: expression, y }
      }
      this.expect(')')
      return expression
    }
    throw errors.expectedExpression(token.column)
  }
}
