/*
 * Builds source-based dependency links independently of evaluation success.
 * referencedNames() collects variable references; its visit() traverses expressions
 * and excludes equation coordinate symbols. buildDependencyGraph() links definition
 * and reference rows; getDependentRows() finds transitive downstream rows safely
 * through cycles, excluding the starting rows.
 */
import { type Expression } from './parser'
import type { ProgramLine } from './program'
import type { DependencyGraph } from './types'
import { distanceNamePairs } from './distance-shorthand'

// Track source references even when evaluation fails or stops at an earlier operand.
export function referencedNames(expression: Expression, definitionName?: string): Set<string> {
  const names = new Set<string>()
  function visit(node: Expression, graph = false, bound: readonly string[] = []) {
    const child = (expression: Expression, coordinates = graph, bindings = bound) => visit(expression, coordinates, bindings)
    switch (node.kind) {
      case 'variable':
        if (!bound.includes(node.name) && (!graph || !['x', 'y', 'xy'].includes(node.name))) names.add(node.name)
        break
      case 'unary': child(node.operand); break
      case 'binary': child(node.left); child(node.right); break
      case 'point': child(node.x); child(node.y); break
      case 'list': for (const item of node.items) child(item); break
      // Indexing, like member access, uses normal evaluation inside Graph().
      case 'index': child(node.object, false); child(node.index, false); break
      // Member access uses normal expression evaluation, including inside Graph().
      case 'member': child(node.object, false); break
      case 'call':
        node.arguments.forEach((argument, index) => {
          const local = node.name === 'Intersect' && index === 3 ?
            [...bound, 'self', ...(node === expression && definitionName ? [definitionName] : [])] : bound
          child(argument, graph, local)
        })
        if (node.graphExpression) child(node.graphExpression, true)
        if (node.conditionExpression) child(node.conditionExpression, false)
        break
    }
  }
  visit(expression)
  return names
}

export function buildDependencyGraph(lines: readonly ProgramLine[]): DependencyGraph {
  const graph: DependencyGraph = {
    references: new Map(), definitions: new Map(), dependencies: new Map(), dependents: new Map(),
  }
  for (const line of lines) {
    graph.references.set(line.row, line.statement ? referencedNames(line.statement.expression, line.name) : new Set())
    graph.dependencies.set(line.row, new Set())
    graph.dependents.set(line.row, new Set())
    for (const name of line.names ?? (line.name ? [line.name] : [])) {
      const rows = graph.definitions.get(name) ?? new Set<number>()
      rows.add(line.row)
      graph.definitions.set(name, rows)
    }
  }
  for (const [row, names] of graph.references) {
    for (const name of [...names]) {
      if ([...graph.definitions.get(name) ?? []].some(definition => definition < row)) continue
      for (const pair of distanceNamePairs(name)) {
        if (pair.every(part => graph.definitions.has(part))) for (const part of pair) names.add(part)
      }
    }
    for (const name of names) {
      for (const definition of graph.definitions.get(name) ?? []) {
        graph.dependencies.get(row)!.add(definition)
        graph.dependents.get(definition)!.add(row)
      }
    }
  }
  return graph
}

// Return all downstream rows, excluding the starting rows, without looping on cycles.
export function getDependentRows(graph: DependencyGraph, rows: Iterable<number>): Set<number> {
  const roots = new Set(rows)
  const visited = new Set(roots)
  const pending = [...roots]
  const result = new Set<number>()
  while (pending.length) {
    for (const row of graph.dependents.get(pending.pop()!) ?? []) {
      if (visited.has(row)) continue
      visited.add(row)
      result.add(row)
      pending.push(row)
    }
  }
  return result
}
