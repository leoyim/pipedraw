// IR -> Jenkinsfile 生成器（统一 4 空格缩进，Declarative 规范输出）
import type {
  IRDocument, IRStage, IRStepNode, IRValue, IRArguments, IRCondition,
  IRPostAction, IRWhenDirective, IRAgent, IRCall, IRLibraryEntry,
  IREnvironmentEntry, IRParameterDefinition, IRToolDefinition, IRCallDirective, IRMatrixBody,
} from '../ir/types.js';

const INDENT = '    ';

export class GenerateError extends Error {
  constructor(message: string) { super(message); }
}

function escapeSingle(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}
function escapeDouble(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

export function emitValue(v: IRValue): string {
  switch (v.kind) {
    case 'string': {
      const multiline = v.value.includes('\n');
      const interpolated = v.interpolated === true;
      if (v.quote === 'triple-single' || (multiline && v.quote === 'single')) {
        return `'''${v.value}'''`;
      }
      if (v.quote === 'triple-double' || (multiline && (interpolated || v.quote === 'double' || v.quote === 'auto'))) {
        return `"""${v.value}"""`;
      }
      if (interpolated) return `"${escapeDouble(v.value)}"`;
      if (v.quote === 'double') return `"${escapeDouble(v.value)}"`;
      return `'${escapeSingle(v.value)}'`;
    }
    case 'number': return String(v.value);
    case 'boolean': return String(v.value);
    case 'null': return 'null';
    case 'variable': return v.expression;
    case 'groovy-expression': {
      // 仅当裸文本是"含 ${} 插值的字符串模板"时才包 GString 双引号；
      // 其余（方法调用、变量引用、表达式）原样输出
      const startsWithQuote = /^['"]/.test(v.code);
      if (!startsWithQuote && /\s/.test(v.code) && /\$\{?[\w.]/.test(v.code)) {
        return `"${escapeDouble(v.code)}"`;
      }
      return v.code;
    }
    case 'credentials-ref': return `'${v.credentialsId}'`;
    case 'list': return `[${v.items.map(emitValue).join(', ')}]`;
    case 'map': return `[${v.entries.map((e) => `${e.key}: ${emitValue(e.value)}`).join(', ')}]`;
  }
}

// style: 'auto' 允许无括号；'forceParens' 强制括号（块体步骤等场景）
function emitArgsCall(call: IRCall, forceParens = false): string {
  const { functionName, arguments: args } = call;
  const pos = args.positional ?? [];
  const named = args.named ?? [];
  // 嵌套调用（groovy-expression）作为位置参数时必须带括号，否则再解析会断裂
  if (!forceParens && pos.some((v) => v.kind === 'groovy-expression')) forceParens = true;
  if (pos.length === 0 && named.length === 0) return `${functionName}()`;
  if (pos.length === 1 && named.length === 0 && !forceParens) {
    return `${functionName} ${emitValue(pos[0])}`;
  }
  if (pos.length === 0 && named.length > 0 && !forceParens) {
    return `${functionName} ${named.map((n) => `${n.name}: ${emitValue(n.value)}`).join(', ')}`;
  }
  const parts = [
    ...pos.map(emitValue),
    ...named.map((n) => `${n.name}: ${emitValue(n.value)}`),
  ];
  return `${functionName}(${parts.join(', ')})`;
}

// steps 上下文里，调用可以带块体
function emitStepCallPlain(call: IRCall): string {
  return emitArgsCall(call);
}

function emitStep(step: IRStepNode, depth: number): string {
  const pad = INDENT.repeat(depth);
  switch (step.kind) {
    case 'step-call': {
      const hasRaw = step.rawCode !== undefined && (step.recognition === 'unknown');
      if (hasRaw && step.rawCode) {
        return reindentBlock(step.rawCode, pad);
      }
      return pad + emitArgsCall({
        functionName: step.functionName,
        arguments: step.arguments,
      });
    }
    case 'block-step': {
      const head = emitArgsCall({ functionName: step.functionName, arguments: step.arguments }, true);
      if (step.body.length === 0) return pad + head;
      const inner = step.body.map((s) => emitStep(s, depth + 1)).join('\n');
      return `${pad}${head} {\n${inner}\n${pad}}`;
    }
    case 'script-block': {
      const inner = reindentBlock(step.code, pad + INDENT);
      return `${pad}script {\n${inner}\n${pad}}`;
    }
    case 'opaque-code': {
      return reindentBlock(step.rawCode, pad);
    }
  }
}

// 将去缩进的原文按当前缩进重新缩进
function reindentBlock(text: string, pad: string): string {
  const dedented = dedentText(text);
  const lines = dedented.split('\n');
  return lines.map((l, i) => (i === 0 ? pad + l : pad + l)).join('\n');
}

function dedentText(text: string): string {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  while (lines.length && lines[0].trim() === '') lines.shift();
  while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
  let min = Infinity;
  for (const l of lines) {
    if (l.trim() === '') continue;
    const m = l.match(/^[ \t]*/)![0].length;
    if (m < min) min = m;
  }
  if (!isFinite(min)) min = 0;
  return lines.map((l) => (l.trim() === '' ? '' : l.slice(min))).join('\n');
}

function emitCondition(c: IRCondition, depth: number): string {
  const pad = INDENT.repeat(depth);
  switch (c.conditionType) {
    case 'allOf':
    case 'anyOf':
    case 'not': {
      const inner = (c.children ?? []).map((ch) => emitCondition(ch, depth + 1)).join('\n');
      return `${pad}${c.conditionType} {\n${inner}\n${pad}}`;
    }
    case 'expression': {
      const inner = reindentBlock(c.expressionCode ?? '', pad);
      return `${pad}expression {\n${inner}\n${pad}}`;
    }
    case 'branch': {
      // branch 条件的参数是位置参数（branch 'main'），UI 侧的命名参数 name 需转换为位置输出
      const args = { ...(c.arguments ?? {}) };
      const nameArg = (args.named ?? []).find((n) => n.name === 'name');
      if (nameArg) {
        args.named = (args.named ?? []).filter((n) => n.name !== 'name');
        args.positional = [nameArg.value, ...(args.positional ?? [])];
      }
      return pad + emitArgsCall({ functionName: 'branch', arguments: args });
    }
    default: {
      return pad + emitArgsCall({ functionName: c.conditionType, arguments: c.arguments ?? {} });
    }
  }
}

function emitWhen(w: IRWhenDirective | undefined, depth: number): string | null {
  if (!w) return null;
  const pad = INDENT.repeat(depth);
  const innerPad = INDENT.repeat(depth + 1);
  const mods: string[] = [];
  if (w.beforeAgent) mods.push(`${innerPad}beforeAgent true`);
  if (w.beforeInput) mods.push(`${innerPad}beforeInput true`);
  if (w.beforeOptions) mods.push(`${innerPad}beforeOptions true`);
  const cond = emitCondition(w.condition, depth + 1);
  const inner = [...mods, cond].join('\n');
  return `${pad}when {\n${inner}\n${pad}}`;
}

function emitStepsBody(items: IRStepNode[], depth: number, keyword: string): string {
  const pad = INDENT.repeat(depth);
  if (items.length === 0) return `${pad}${keyword} { }`;
  const inner = items.map((s) => emitStep(s, depth + 1)).join('\n');
  return `${pad}${keyword} {\n${inner}\n${pad}}`;
}

function emitPost(actions: IRPostAction[] | undefined, depth: number): string | null {
  if (!actions || actions.length === 0) return null;
  const pad = INDENT.repeat(depth);
  const blocks = actions.map((a) => emitStepsBody(a.steps.items, depth + 1, a.condition)).join('\n');
  return `${pad}post {\n${blocks}\n${pad}}`;
}

function emitEnvironment(entries: IREnvironmentEntry[] | undefined, depth: number): string | null {
  if (!entries || entries.length === 0) return null;
  const pad = INDENT.repeat(depth);
  const lines = entries.map((e) => `${pad}${INDENT}${e.name} = ${emitValue(e.value)}`);
  return `${pad}environment {\n${lines.join('\n')}\n${pad}}`;
}

function emitAgent(agent: IRAgent, depth: number): string {
  const pad = INDENT.repeat(depth);
  const pad2 = INDENT.repeat(depth + 1);
  if (agent.mode === 'any') return `${pad}agent any`;
  if (agent.mode === 'none') return `${pad}agent none`;
  const args = agent.arguments ?? {};
  const pos = args.positional ?? [];
  const named = args.named ?? [];
  if (agent.mode === 'label') {
    const v = pos[0] ?? named[0]?.value;
    return `${pad}agent {\n${pad2}label ${v ? emitValue(v) : "'default'"}\n${pad}}`;
  }
  // node / docker / dockerfile / kubernetes：嵌套块，每项独立一行 `name value`
  const inner = [
    ...named.map((n) => `${pad2}${INDENT}${n.name} ${emitValue(n.value)}`),
    ...pos.map((v) => `${pad2}${INDENT}${agent.mode} ${emitValue(v)}`),
  ].filter(Boolean).join('\n');
  return `${pad}agent {\n${pad2}${agent.mode} {\n${inner}\n${pad2}}\n${pad}}`;
}

function emitCallDirectives(list: IRCallDirective[] | undefined, depth: number, keyword: string): string | null {
  if (!list || list.length === 0) return null;
  const pad = INDENT.repeat(depth);
  const lines = list.map((d) => pad + INDENT + emitCall(d.call));
  return `${pad}${keyword} {\n${lines.join('\n')}\n${pad}}`;
}

function emitCall(call: IRCall): string {
  return emitArgsCall(call);
}

function emitParameters(list: IRParameterDefinition[] | undefined, depth: number): string | null {
  if (!list || list.length === 0) return null;
  const pad = INDENT.repeat(depth);
  const lines = list.map((p) => {
    const args = p.arguments ?? {};
    const pos = args.positional ?? [];
    const named = args.named ?? [];
    const parts = [
      ...pos.map(emitValue),
      ...named.map((n) => `${n.name}: ${emitValue(n.value)}`),
    ];
    // Declarative 参数声明必须有 name 属性；IR 的 p.name 若未在命名参数中出现则自动补齐
    if (p.name && !named.some((n) => n.name === 'name')) {
      parts.unshift(`name: '${p.name.replace(/'/g, "\\'")}'`);
    }
    return `${pad}${INDENT}${p.parameterType}(${parts.join(', ')})`;
  });
  return `${pad}parameters {\n${lines.join('\n')}\n${pad}}`;
}

function emitTools(list: IRToolDefinition[] | undefined, depth: number): string | null {
  if (!list || list.length === 0) return null;
  const pad = INDENT.repeat(depth);
  const lines = list.map((t) => `${pad}${INDENT}${t.toolType} ${emitValue(t.version)}`);
  return `${pad}tools {\n${lines.join('\n')}\n${pad}}`;
}

function emitLibraries(list: IRLibraryEntry[] | undefined, depth: number): string | null {
  if (!list || list.length === 0) return null;
  const pad = INDENT.repeat(depth);
  const lines = list.map((l) => {
    const id = l.version ? `${l.name}@${l.version}` : l.name;
    return `${pad}${INDENT}lib '${id}'`;
  });
  return `${pad}libraries {\n${lines.join('\n')}\n${pad}}`;
}

function emitMatrix(body: IRMatrixBody, depth: number): string {
  const pad = INDENT.repeat(depth);
  const axisLines = body.axes.map((a) =>
    `${pad}${INDENT}axis {\n${pad}${INDENT}${INDENT}name '${a.name}'\n${pad}${INDENT}${INDENT}values ${JSON.stringify(a.values).replace(/"/g, "'").replace(/,/g, ', ')}\n${pad}${INDENT}}`);
  const excludeLines = (body.excludes ?? []).map((ex) => {
    const axisBlocks = (ex.axes ?? []).map((a) =>
      `${pad}${INDENT}${INDENT}axis {\n${pad}${INDENT}${INDENT}${INDENT}name '${a.name}'\n${pad}${INDENT}${INDENT}${INDENT}values ${a.values.map((v) => `'${v}'`).join(', ')}\n${pad}${INDENT}${INDENT}}`);
    return `${pad}${INDENT}exclude {\n${axisBlocks.join('\n')}\n${pad}${INDENT}}`;
  });
  const stagesInner = body.stages.map((st) => emitStage(st, depth + 1)).join('\n');
  const parts = [axisLines.join('\n')];
  if (excludeLines.length) parts.push(`${pad}${INDENT}excludes {\n${excludeLines.join('\n')}\n${pad}${INDENT}}`);
  parts.push(`${pad}${INDENT}stages {\n${stagesInner}\n${pad}${INDENT}}`);
  return `${pad}matrix {\n${parts.filter(Boolean).join('\n')}\n${pad}}`;
}

function emitStage(stage: IRStage, depth: number): string {
  const pad = INDENT.repeat(depth);
  const parts: string[] = [];
  if (stage.agent) parts.push(emitAgent(stage.agent, depth + 1));
  const when = emitWhen(stage.when, depth + 1);
  if (when) parts.push(when);
  const env = emitEnvironment(stage.environment, depth + 1);
  if (env) parts.push(env);
  const tools = emitTools(stage.tools, depth + 1);
  if (tools) parts.push(tools);
  const opts = emitCallDirectives(stage.options, depth + 1, 'options');
  if (opts) parts.push(opts);
  if (stage.input) parts.push(`${pad}${INDENT}input ${emitCall(stage.input.call)}`);
  const post = emitPost(stage.post, depth + 1);
  if (post) parts.push(post);

  switch (stage.body.kind) {
    case 'steps':
      parts.push(emitStepsBody(stage.body.items, depth + 1, 'steps'));
      break;
    case 'stages':
      parts.push(`${pad}${INDENT}stages {\n${stage.body.stages.map((s) => emitStage(s, depth + 2)).join('\n')}\n${pad}${INDENT}}`);
      break;
    case 'parallel': {
      // failFast 是 stage 级指令，输出在 stage 块内、parallel 之前
      if (stage.body.failFast) parts.push(`${pad}${INDENT}failFast true`);
      const branches = stage.body.branches.map((b) => emitStage(b, depth + 2)).join('\n');
      parts.push(`${pad}${INDENT}parallel {\n${branches}\n${pad}${INDENT}}`);
      break;
    }
    case 'matrix':
      parts.push(emitMatrix(stage.body, depth + 1));
      break;
  }
  return `${pad}stage('${stage.name.replace(/'/g, "\\'")}') {\n${parts.join('\n')}\n${pad}}`;
}

export function generateJenkinsfile(doc: IRDocument): string {
  const p = doc.pipeline;
  const d1 = INDENT;
  const parts: string[] = [];
  parts.push(emitAgent(p.agent, 1));
  const env = emitEnvironment(p.environment, 1);
  if (env) parts.push(env);
  const tools = emitTools(p.tools, 1);
  if (tools) parts.push(tools);
  const opts = emitCallDirectives(p.options, 1, 'options');
  if (opts) parts.push(opts);
  const params = emitParameters(p.parameters, 1);
  if (params) parts.push(params);
  const triggers = emitCallDirectives(p.triggers, 1, 'triggers');
  if (triggers) parts.push(triggers);
  const libs = emitLibraries(p.libraries, 1);
  if (libs) parts.push(libs);
  const stages = p.stages.map((s) => emitStage(s, 2)).join('\n');
  parts.push(`${d1}stages {\n${stages}\n${d1}}`);
  const post = emitPost(p.post, 1);
  if (post) parts.push(post);
  return `pipeline {\n${parts.filter(Boolean).join('\n')}\n}\n`;
}
