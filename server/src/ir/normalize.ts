// 规范化：剥离表示层差异，用于双向一致性比较
// normalize(parse(generate(IR))) == normalize(IR)
import type {
  IRDocument, IRStage, IRStepNode, IRValue, IRCondition, IRPostAction,
  IRWhenDirective, IRAgent, IRArguments, IRStageBody,
} from './types.js';

function canonicalId(path: string): string {
  return 'n' + path.replace(/[^A-Za-z0-9]/g, '_');
}

function normValue(v: IRValue | undefined): unknown {
  if (v === undefined) return undefined;
  switch (v.kind) {
    case 'string':
      // quote 是生成提示，不参与语义比较；interpolated 参与语义
      return { kind: 'string', value: v.value, interpolated: v.interpolated === true };
    case 'groovy-expression':
      return { kind: 'groovy-expression', code: v.code.trim() };
    case 'list': return { kind: 'list', items: v.items.map(normValue) };
    case 'map':
      return {
        kind: 'map',
        entries: v.entries.map((e) => ({ key: e.key, value: normValue(e.value) })),
      };
    default: return { kind: v.kind, value: (v as { value: unknown }).value ?? null };
  }
}

function normArgs(a: IRArguments | undefined): { positional: unknown[]; named: unknown[] } {
  return {
    positional: (a?.positional ?? []).map(normValue),
    named: (a?.named ?? []).map((n) => ({ name: n.name, value: normValue(n.value) })),
  };
}

// 多行原文统一去缩进后比较
export function dedent(text: string): string {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  while (lines.length && lines[0].trim() === '') lines.shift();
  while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
  let minIndent = Infinity;
  for (const l of lines) {
    if (l.trim() === '') continue;
    const m = l.match(/^[ \t]*/)![0].length;
    if (m < minIndent) minIndent = m;
  }
  if (!isFinite(minIndent)) minIndent = 0;
  return lines.map((l) => (l.trim() === '' ? '' : l.slice(minIndent))).join('\n');
}

function normStep(s: IRStepNode): unknown {
  const base: Record<string, unknown> = {
    id: s.id, // id 由外层统一按路径重写
  };
  if (s.kind === 'step-call' || s.kind === 'block-step') {
    base.kind = s.kind;
    base.functionName = s.functionName;
    base.args = normArgs(s.arguments);
    base.recognition = s.recognition ?? 'registered';
    base.componentId = s.componentId ?? null;
    if (s.kind === 'block-step') base.body = s.body.map(normStep);
    // rawCode 是源码痕迹，不参与语义
  } else if (s.kind === 'script-block') {
    base.kind = 'script-block';
    base.code = dedent(s.code);
  } else {
    base.kind = 'opaque-code';
    base.language = s.language;
    base.rawCode = dedent(s.rawCode);
    base.preservation = {
      safeToMove: s.preservation.safeToMove,
      safeToDelete: s.preservation.safeToDelete,
    };
  }
  return base;
}

function normSteps(items: IRStepNode[]): unknown[] { return items.map(normStep); }

function normCondition(c: IRCondition): unknown {
  return {
    conditionType: c.conditionType,
    args: normArgs(c.arguments),
    children: (c.children ?? []).map(normCondition),
    expressionCode: c.expressionCode ? dedent(c.expressionCode) : null,
  };
}

function normWhen(w: IRWhenDirective | undefined): unknown {
  if (!w) return null;
  return {
    beforeAgent: w.beforeAgent === true,
    beforeInput: w.beforeInput === true,
    beforeOptions: w.beforeOptions === true,
    condition: normCondition(w.condition),
  };
}

function normPost(p: IRPostAction): unknown {
  return { condition: p.condition, steps: normSteps(p.steps.items) };
}

function normAgent(a: IRAgent): unknown {
  return {
    mode: a.mode,
    args: normArgs(a.arguments),
    rawDsl: a.rawDsl ?? null,
  };
}

function normBody(b: IRStageBody): unknown {
  switch (b.kind) {
    case 'steps': return { kind: 'steps', items: normSteps(b.items) };
    case 'stages': return { kind: 'stages', stages: b.stages.map(normStage) };
    case 'parallel':
      return { kind: 'parallel', failFast: b.failFast === true, branches: b.branches.map(normStage) };
    case 'matrix':
      return {
        kind: 'matrix',
        axes: b.axes.map((a) => ({ name: a.name, values: [...a.values] })),
        excludes: (b.excludes ?? []).map((e) => ({ axes: (e.axes ?? []).map((x) => ({ ...x })) })),
        stages: b.stages.map(normStage),
      };
  }
}

function normStage(s: IRStage): unknown {
  return {
    id: s.id,
    name: s.name,
    agent: s.agent ? normAgent(s.agent) : null,
    when: normWhen(s.when),
    environment: (s.environment ?? []).map((e) => ({ name: e.name, value: normValue(e.value) })),
    options: (s.options ?? []).map((o) => ({ functionName: o.call.functionName, args: normArgs(o.call.arguments) })),
    tools: (s.tools ?? []).map((t) => ({ toolType: t.toolType, version: normValue(t.version) })),
    input: s.input ? { functionName: s.input.call.functionName, args: normArgs(s.input.call.arguments) } : null,
    post: (s.post ?? []).map(normPost),
    body: normBody(s.body),
  };
}

export function normalizeIR(doc: IRDocument): unknown {
  const p = doc.pipeline;
  // 按 JSON 路径重写 id，使 round-trip 的 id 差异不影响相等性
  let si = 0;
  const stages = p.stages.map((st) => {
    const clone = structuredClone(st);
    clone.id = canonicalId(`/stages/${si++}`);
    return clone;
  });
  return {
    agent: normAgent(p.agent),
    environment: (p.environment ?? []).map((e) => ({ name: e.name, value: normValue(e.value) })),
    options: (p.options ?? []).map((o) => ({ functionName: o.call.functionName, args: normArgs(o.call.arguments) })),
    parameters: (p.parameters ?? []).map((x) => ({
      parameterType: x.parameterType, name: x.name, args: normArgs(x.arguments),
    })),
    triggers: (p.triggers ?? []).map((t) => ({ functionName: t.call.functionName, args: normArgs(t.call.arguments) })),
    tools: (p.tools ?? []).map((t) => ({ toolType: t.toolType, version: normValue(t.version) })),
    libraries: (p.libraries ?? []).map((l) => ({ name: l.name, version: l.version ?? null })),
    stages: stages.map(normStage),
    post: (p.post ?? []).map(normPost),
  };
}
