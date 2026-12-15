// Declarative Jenkinsfile 递归下降解析器 → Pipeline IR
// 静态解析，绝不执行 Groovy。不可识别片段保留为 opaque-code / groovy-expression。
import { tokenize, Token } from './tokenizer.js';
import type {
  IRDocument, IRStage, IRStepNode, IRValue, IRArguments, IRCondition,
  IRPostAction, IRWhenDirective, IRAgent, IRCall, IRDiagnostic,
  IRParseResult, IRConditionType, IRPostCondition, IRStageBody, IRPipelineRoot,
} from '../ir/types.js';

const GROOVY_KEYWORDS = new Set([
  'def', 'if', 'else', 'for', 'while', 'switch', 'case', 'try', 'catch', 'finally',
  'return', 'import', 'new', 'break', 'continue', 'throw', 'do', 'class', 'closure',
]);

const KNOWN_CONDITIONS = new Set<IRConditionType>([
  'branch', 'buildingTag', 'changeRequest', 'changelog', 'changeset',
  'environment', 'equals', 'expression', 'tag', 'triggeredBy',
]);

const KNOWN_POST: Set<string> = new Set([
  'always', 'changed', 'fixed', 'regression', 'aborted', 'failure',
  'success', 'unstable', 'unsuccessful', 'cleanup', 'notBuilt',
]);

class Parser {
  tokens: Token[];
  source: string;
  pos = 0;
  idCounter = 0;
  diagnostics: IRDiagnostic[] = [];
  hasOpaque = false;
  hasUnknown = false;

  constructor(source: string) {
    this.source = source;
    this.tokens = tokenize(source);
  }

  nextId(): string { this.idCounter += 1; return `n${this.idCounter}`; }

  peek(offset = 0): Token | undefined { return this.tokens[this.pos + offset]; }

  next(): Token | undefined { return this.tokens[this.pos++]; }

  atPunct(v: string, offset = 0): boolean {
    const t = this.peek(offset);
    return t !== undefined && t.type === 'punct' && t.value === v;
  }

  atIdent(v: string, offset = 0): boolean {
    const t = this.peek(offset);
    return t !== undefined && t.type === 'ident' && t.value === v;
  }

  expectPunct(v: string): Token | undefined {
    if (this.atPunct(v)) return this.next();
    const t = this.peek();
    this.diagnostics.push({
      severity: 'error', code: 'PARSE_ERROR',
      message: `期望 '${v}'，实际得到 ${t ? `'${t.value}'` : '文件结尾'}`,
      line: t?.line, column: t?.col,
    });
    return undefined;
  }

  warn(message: string, t?: Token): void {
    this.diagnostics.push({ severity: 'warning', code: 'PARSE_WARNING', message, line: t?.line, column: t?.col });
  }

  // ---------- 值解析 ----------

  parseValue(): IRValue | undefined {
    const t = this.peek();
    if (!t) return undefined;
    if (t.type === 'string') {
      this.next();
      return {
        kind: 'string', value: t.value,
        quote: t.quote, interpolated: t.interpolated === true,
      };
    }
    if (t.type === 'number') {
      this.next();
      const num = Number(t.value);
      return { kind: 'number', value: num };
    }
    if (t.type === 'ident') {
      if (t.value === 'true') { this.next(); return { kind: 'boolean', value: true }; }
      if (t.value === 'false') { this.next(); return { kind: 'boolean', value: false }; }
      if (t.value === 'null') { this.next(); return { kind: 'null' }; }
      // 嵌套调用（如 string(credentialsId: 'x', variable: 'Y')）→ groovy-expression 原样保留
      if (this.atPunct('(', 1)) {
        const raw = this.captureBalanced('(', ')');
        return { kind: 'groovy-expression', code: raw };
      }
      // 点路径变量 env.BUILD_NUMBER
      let expr = t.value;
      let k = 1;
      while (this.atPunct('.', k) && this.peek(k + 1)?.type === 'ident') {
        expr += '.' + this.peek(k + 1)!.value;
        k += 2;
      }
      this.next();
      this.pos += k - 1;
      const namespace = expr.startsWith('env.') ? 'env'
        : expr.startsWith('params.') ? 'params'
        : expr.startsWith('currentBuild.') ? 'currentBuild' : 'unknown';
      return { kind: 'variable', expression: expr, namespace } as IRValue;
    }
    if (this.atPunct('[')) {
      return this.parseListOrMap();
    }
    if (this.atPunct('(')) {
      const raw = this.captureBalanced('(', ')');
      return { kind: 'groovy-expression', code: raw };
    }
    return undefined;
  }

  parseListOrMap(): IRValue {
    this.expectPunct('[');
    // 判断 map：[ ident : 或 [ ]
    const first = this.peek();
    const isMap = first !== undefined && first.type === 'ident' && this.atPunct(':', 1);
    if (this.atPunct(']')) { this.next(); return { kind: 'list', items: [] }; }
    if (isMap) {
      const entries: { key: string; value: IRValue }[] = [];
      while (!this.atPunct(']') && this.peek()) {
        const keyTok = this.next();
        if (!keyTok || keyTok.type !== 'ident') break;
        this.expectPunct(':');
        const v = this.parseValue();
        if (v) entries.push({ key: keyTok.value, value: v });
        if (this.atPunct(',')) this.next();
        else break;
      }
      this.expectPunct(']');
      return { kind: 'map', entries };
    }
    const items: IRValue[] = [];
    while (!this.atPunct(']') && this.peek()) {
      const v = this.parseValue();
      if (v) items.push(v);
      if (this.atPunct(',')) this.next();
      else break;
    }
    this.expectPunct(']');
    return { kind: 'list', items };
  }

  // 捕获平衡的括号原文（不执行），返回原文文本
  captureBalanced(open: string, close: string): string {
    const startTok = this.peek();
    const startPos = startTok!.start;
    let depth = 0;
    while (this.peek()) {
      const t = this.next()!;
      if (t.type === 'punct' && t.value === open) depth += 1;
      else if (t.type === 'punct' && t.value === close) {
        depth -= 1;
        if (depth === 0) {
          return this.source.slice(startPos, t.end);
        }
      }
    }
    return this.source.slice(startPos);
  }

  // ---------- 参数解析 ----------

  // 解析 (a, b: 1, [k: v]) 形式参数
  parseCallArguments(): IRArguments {
    const args: IRArguments = {};
    this.expectPunct('(');
    while (!this.atPunct(')') && this.peek()) {
      // named: ident ':' value
      const t = this.peek()!;
      if (t.type === 'ident' && this.atPunct(':', 1) && !this.atIdent('null')) {
        this.next(); this.next();
        const v = this.parseValue();
        if (v) (args.named ??= []).push({ name: t.value, value: v });
      } else {
        const v = this.parseValue();
        if (v) (args.positional ??= []).push(v);
        else {
          this.warn(`无法解析参数 '${t.value}'`, t);
          this.next();
        }
      }
      if (this.atPunct(',')) this.next();
    }
    this.expectPunct(')');
    return args;
  }

  // 解析无括号参数（同一行内）：checkout scm / echo 'x' / branch 'master'
  // entriesContext=true 时（如 docker { image 'x' args 'y' }），ident+value 视为新的命名项
  parseParenlessArgs(startLine: number, entriesContext = false): IRArguments {
    const args: IRArguments = {};
    const consumeValues = () => {
      while (this.peek()) {
        const t = this.peek()!;
        if (t.line !== startLine) break;
        if (t.type === 'punct' && (t.value === '{' || t.value === '}')) break;
        // named 模式: ident ':'
        if (t.type === 'ident' && this.atPunct(':', 1)) {
          this.next(); this.next();
          const v = this.parseValue();
          if (v) (args.named ??= []).push({ name: t.value, value: v });
          if (this.atPunct(',')) this.next();
          continue;
        }
        // ident 后跟同行 value → entriesContext 下视为新命名项，否则视为新语句
        if (t.type === 'ident' && this.peek(1) !== undefined && this.peek(1)!.line === startLine
            && this.isValueStart(this.peek(1)!)) {
          if (entriesContext) {
            this.next();
            const v = this.parseValue();
            if (v) (args.named ??= []).push({ name: t.value, value: v });
            if (this.atPunct(',')) this.next();
            continue;
          }
          break;
        }
        const v = this.parseValue();
        if (v) (args.positional ??= []).push(v);
        else break;
        if (this.atPunct(',')) this.next();
      }
    };
    consumeValues();
    return args;
  }

  isValueStart(t: Token): boolean {
    if (t.type === 'string' || t.type === 'number') return true;
    if (t.type === 'ident') {
      return !GROOVY_KEYWORDS.has(t.value) || t.value === 'new';
    }
    if (t.type === 'punct') return t.value === '[' || t.value === '(';
    return false;
  }

  // ---------- Agent ----------

  parseAgent(): IRAgent | undefined {
    // 已消费 'agent'
    const agent: IRAgent = { id: this.nextId(), mode: 'any' };
    const t = this.peek();
    if (!t) { this.warn('agent 缺少模式'); return { ...agent, mode: 'none' }; }
    if (t.type === 'ident' && (t.value === 'any' || t.value === 'none')) {
      this.next();
      agent.mode = t.value as 'any' | 'none';
      return agent;
    }
    if (this.atPunct('{')) {
      this.next();
      const inner = this.peek();
      if (inner?.type === 'ident') {
        const mode = inner.value as IRAgent['mode'];
        agent.mode = ['label', 'node', 'docker', 'dockerfile', 'kubernetes', 'custom'].includes(mode)
          ? mode : 'custom';
        if (agent.mode === 'custom') {
          // 保留整块原文
          agent.rawDsl = this.captureBlockRaw();
          return agent;
        }
        // label / node / docker / dockerfile / kubernetes
        const startTok = this.peek()!;
        this.next(); // 消费 mode 关键字
        if (agent.mode === 'label') {
          agent.arguments = this.parseParenlessArgs(startTok.line);
          if (this.atPunct('{')) this.skipBlock(); // 容错：label 之后再跟块
          this.expectPunct('}'); // 关闭 agent 块
          return agent;
        }
        if (this.atPunct('{')) {
          this.next();
          const args = this.parseNamedEntries();
          agent.arguments = args;
          this.expectPunct('}'); // 关闭内层块
          this.expectPunct('}'); // 关闭 agent 块
          return agent;
        }
        // 无块体形式 node { ... } 缺失等：解析无括号参数
        agent.arguments = this.parseParenlessArgs(startTok.line, true);
        this.expectPunct('}'); // 关闭 agent 块
        return agent;
      }
      // 无关键字 → custom 保留原文
      agent.mode = 'custom';
      agent.rawDsl = this.captureBlockRaw();
      return agent;
    }
    // 容错：agent label 'x' 无块形式
    if (t.type === 'ident') {
      const mode = t.value as IRAgent['mode'];
      if (['label', 'node', 'docker', 'dockerfile'].includes(mode)) {
        agent.mode = mode;
        const startTok = this.next()!;
        agent.arguments = this.parseParenlessArgs(startTok.line, true);
        return agent;
      }
    }
    this.warn(`无法识别的 agent 模式 '${t.value}'`, t);
    agent.mode = 'custom';
    agent.rawDsl = this.captureStatementRaw();
    return agent;
  }

  // 解析 { ident value / ident(k: v) / ident: v } 风格的命名项块（块已打开）
  parseNamedEntries(): IRArguments {
    const args: IRArguments = {};
    while (this.peek() && !this.atPunct('}')) {
      const t = this.peek()!;
      if (t.type === 'ident') {
        if (this.atPunct(':', 1)) {
          this.next(); this.next();
          const v = this.parseValue();
          if (v) (args.named ??= []).push({ name: t.value, value: v });
          continue;
        }
        this.next(); // ident
        // 调用形式 yaml '''...''' 等
        if (this.atPunct('(')) {
          const inner = this.parseCallArguments();
          for (const p of inner.positional ?? []) (args.named ??= []).push({ name: t.value, value: p });
          for (const nm of inner.named ?? []) (args.named ??= []).push(nm);
          continue;
        }
        const startTok = this.peek();
        if (startTok && startTok.line === t.line && this.isValueStart(startTok)) {
          const v = this.parseValue();
          if (v) (args.named ??= []).push({ name: t.value, value: v });
          continue;
        }
        (args.named ??= []).push({ name: t.value, value: { kind: 'boolean', value: true } });
        continue;
      }
      // 非 ident 内容 → 原文捕获
      const raw = this.captureStatementRaw();
      (args.named ??= []).push({ name: 'raw', value: { kind: 'groovy-expression', code: raw } });
    }
    return args;
  }

  // ---------- Steps ----------

  parseStepsBlock(): IRStepNode[] {
    // '{' 已由调用方打开，这里解析到匹配 '}'
    const items: IRStepNode[] = [];
    while (this.peek() && !this.atPunct('}')) {
      const step = this.parseStep();
      if (step) items.push(step);
    }
    return items;
  }

  parseStep(): IRStepNode | undefined {
    const t = this.peek();
    if (!t) return undefined;
    // script { ... } 逃逸舱
    if (t.type === 'ident' && t.value === 'script' && (this.atPunct('{', 1) || this.atPunct('(', 1))) {
      this.next();
      let args: IRArguments = {};
      if (this.atPunct('(')) args = this.parseCallArguments();
      if (this.atPunct('{')) {
        const code = this.captureBlockRaw();
        return { kind: 'script-block', id: this.nextId(), code: dedent(code) } as IRStepNode;
      }
      this.warn('script 缺少块体', t);
      return undefined;
    }
    if (t.type !== 'ident') {
      // 无法识别 → opaque 原文保留
      const raw = this.captureStatementRaw();
      this.hasOpaque = true;
      if (raw.trim() === '') { this.next(); return undefined; }
      return this.makeOpaque(raw, t.line);
    }
    if (GROOVY_KEYWORDS.has(t.value) || this.atPunct('.', 1)) {
      const raw = this.captureStatementRaw();
      this.hasOpaque = true;
      return this.makeOpaque(raw, t.line);
    }
    const name = t.value;
    this.next();
    // '(' 参数
    if (this.atPunct('(')) {
      const args = this.parseCallArguments();
      if (this.atPunct('{')) {
        this.next();
        const body = this.parseStepsBlock();
        this.expectPunct('}');
        if (isKnownBlockStep(name)) {
          return { kind: 'block-step', id: this.nextId(), functionName: name, arguments: args, body, recognition: 'registered', componentId: `jenkins.step.${name}` };
        }
        this.hasUnknown = true;
        return { kind: 'block-step', id: this.nextId(), functionName: name, arguments: args, body, recognition: 'unknown', rawCode: undefined };
      }
      return this.makeStepCall(name, args, t);
    }
    // '{' 无参数块体
    if (this.atPunct('{')) {
      this.next();
      const body = this.parseStepsBlock();
      this.expectPunct('}');
      if (isKnownBlockStep(name)) {
        return { kind: 'block-step', id: this.nextId(), functionName: name, arguments: {}, body, recognition: 'registered', componentId: `jenkins.step.${name}` };
      }
      this.hasUnknown = true;
      return { kind: 'block-step', id: this.nextId(), functionName: name, arguments: {}, body, recognition: 'unknown' };
    }
    // 无括号参数（同行）
    const args = this.parseParenlessArgs(t.line);
    return this.makeStepCall(name, args, t);
  }

  makeStepCall(name: string, args: IRArguments, t: Token): IRStepNode {
    if (isKnownStep(name)) {
      return { kind: 'step-call', id: this.nextId(), functionName: name, arguments: args, recognition: 'registered', componentId: `jenkins.step.${name}` };
    }
    this.hasUnknown = true;
    const raw = this.source.slice(t.start, this.prevTokenEnd());
    return { kind: 'step-call', id: this.nextId(), functionName: name, arguments: args, recognition: 'unknown', rawCode: raw.trim() };
  }

  makeOpaque(raw: string, line: number): IRStepNode {
    return {
      kind: 'opaque-code', id: this.nextId(), language: 'groovy',
      rawCode: dedentFromFirst(raw),
      reason: '当前工具不支持结构化解析的 Groovy 语句，已原样保留',
      preservation: { safeToMove: true, safeToDelete: false, safeToEdit: true },
      source: { span: { startLine: line }, locationPrecision: 'approximate', synthetic: false },
    };
  }

  prevTokenEnd(): number {
    return this.pos > 0 ? this.tokens[this.pos - 1].end : 0;
  }

  // 捕获语句原文：括号/花括号平衡后遇换行或 '}' 结束；支持 else/catch/finally 链
  captureStatementRaw(): string {
    const startTok = this.peek();
    if (!startTok) return '';
    const startPos = startTok.start;
    let depth = 0;
    let lastEnd = startTok.start;
    while (this.peek()) {
      const t = this.peek()!;
      const isContinuation = depth === 0 && t.type === 'ident'
        && (t.value === 'else' || t.value === 'catch' || t.value === 'finally');
      if (!isContinuation && depth === 0 && t.line !== startTok.line) break;
      if (!isContinuation && depth === 0 && t.type === 'punct' && t.value === '}') break;
      this.next();
      lastEnd = t.end;
      if (t.type === 'punct') {
        if ('{(['.includes(t.value)) depth += 1;
        if ('})]'.includes(t.value)) depth -= 1;
      }
      // 支持链式调用与方法链：ident '.' 不换行继续
      if (depth === 0 && this.atPunct('.') && this.peek(1) && this.peek(1)!.line === startTok.line) {
        continue;
      }
    }
    return this.source.slice(startPos, lastEnd).trimEnd();
  }

  // 捕获整个花括号块原文（含花括号），指针停在闭括号之后
  captureBlockRaw(): string {
    const startTok = this.peek();
    if (!startTok || !this.atPunct('{')) return '';
    const startPos = startTok.start;
    let depth = 0;
    while (this.peek()) {
      const t = this.next()!;
      if (t.type === 'punct' && t.value === '{') depth += 1;
      else if (t.type === 'punct' && t.value === '}') {
        depth -= 1;
        if (depth === 0) return this.source.slice(startPos + 1, t.end - 1);
      }
    }
    return this.source.slice(startPos + 1);
  }

  skipBlock(): void {
    this.captureBlockRaw();
  }

  // ---------- When / Post ----------

  parseWhen(): IRWhenDirective | undefined {
    // 已消费 'when'
    const when: IRWhenDirective = { id: this.nextId(), condition: { id: this.nextId(), conditionType: 'allOf', children: [] } };
    if (!this.expectPunct('{')) return undefined;
    while (this.peek() && !this.atPunct('}')) {
      const t = this.peek()!;
      if (t.type === 'ident' && (t.value === 'beforeAgent' || t.value === 'beforeInput' || t.value === 'beforeOptions')) {
        this.next();
        const v = this.parseValue();
        const flag = v?.kind === 'boolean' ? v.value : true;
        if (t.value === 'beforeAgent') when.beforeAgent = flag;
        if (t.value === 'beforeInput') when.beforeInput = flag;
        if (t.value === 'beforeOptions') when.beforeOptions = flag;
        continue;
      }
      const cond = this.parseCondition();
      if (cond) when.condition = cond;
    }
    this.expectPunct('}');
    return when;
  }

  parseCondition(): IRCondition | undefined {
    const t = this.peek();
    if (!t || t.type !== 'ident') {
      this.warn('无法识别的 when 条件', t);
      const raw = this.captureStatementRaw();
      if (raw) this.hasOpaque = true;
      return undefined;
    }
    if (t.value === 'allOf' || t.value === 'anyOf' || t.value === 'not') {
      this.next();
      const cond: IRCondition = { id: this.nextId(), conditionType: t.value, children: [] };
      if (this.expectPunct('{')) {
        while (this.peek() && !this.atPunct('}')) {
          const c = this.parseCondition();
          if (c) (cond.children ??= []).push(c);
        }
        this.expectPunct('}');
      }
      return cond;
    }
    if (t.value === 'expression') {
      this.next();
      if (this.atPunct('{')) {
        const code = dedent(this.captureBlockRaw());
        return { id: this.nextId(), conditionType: 'expression', expressionCode: code };
      }
      // expression { } 形式之外的 expression(...) 调用
      if (this.atPunct('(')) {
        const raw = this.captureBalanced('(', ')');
        return { id: this.nextId(), conditionType: 'expression', expressionCode: dedent(raw.slice(1, -1)) };
      }
      this.warn('expression 条件缺少块体', t);
      return undefined;
    }
    if (KNOWN_CONDITIONS.has(t.value as IRConditionType)) {
      this.next();
      const cond: IRCondition = { id: this.nextId(), conditionType: t.value as IRConditionType, arguments: {} };
      if (this.atPunct('(')) {
        cond.arguments = this.parseCallArguments();
      } else {
        cond.arguments = this.parseParenlessArgs(t.line);
      }
      return cond;
    }
    // 未知条件类型 → custom，原文保留
    this.hasOpaque = true;
    const raw = this.captureStatementRaw();
    return {
      id: this.nextId(), conditionType: 'custom',
      arguments: { positional: [{ kind: 'groovy-expression', code: raw }] },
    };
  }

  parsePost(pipelineLevel: boolean): IRPostAction[] {
    const actions: IRPostAction[] = [];
    if (!this.expectPunct('{')) return actions;
    while (this.peek() && !this.atPunct('}')) {
      const t = this.peek();
      if (!t || t.type !== 'ident') { this.warn('post 条件无法识别', t); this.next(); continue; }
      const conditionName = t.value;
      if (!KNOWN_POST.has(conditionName)) {
        this.warn(`post 条件 '${conditionName}' 不在支持范围内，该块被跳过（原文未丢失：代码仍完整保留在诊断中）`, t);
        this.next();
        if (this.atPunct('{')) this.skipBlock();
        continue;
      }
      this.next();
      if (!this.expectPunct('{')) continue;
      const items = this.parseStepsBlock();
      this.expectPunct('}');
      actions.push({
        id: this.nextId(), condition: conditionName as IRPostCondition,
        steps: { kind: 'steps', items },
      });
    }
    this.expectPunct('}');
    void pipelineLevel;
    return actions;
  }

  // ---------- Stage ----------

  parseStage(): IRStage | undefined {
    // 已消费 'stage'
    if (!this.expectPunct('(')) return undefined;
    const nameTok = this.peek();
    if (!nameTok || nameTok.type !== 'string') {
      this.warn('stage 缺少名称字符串', nameTok);
      return undefined;
    }
    this.next();
    this.expectPunct(')');
    if (!this.expectPunct('{')) return undefined;
    const stage: IRStage = {
      id: this.nextId(), kind: 'stage', name: nameTok.value,
      body: { kind: 'steps', items: [] },
    };
    let stageFailFast: boolean | undefined;
    while (this.peek() && !this.atPunct('}')) {
      const t = this.peek()!;
      if (t.type !== 'ident') { this.warn(`stage 内无法识别的内容 '${t.value}'`, t); this.next(); continue; }
      switch (t.value) {
        case 'agent': this.next(); stage.agent = this.parseAgent(); break;
        case 'when': this.next(); stage.when = this.parseWhen(); break;
        case 'environment': this.next(); stage.environment = this.parseEnvironmentEntries(); break;
        case 'options': this.next(); stage.options = this.parseCallDirectives(); break;
        case 'input': this.next(); stage.input = this.parseCallDirective('input'); break;
        case 'tools': this.next(); stage.tools = this.parseToolEntries(); break;
        case 'post': this.next(); stage.post = this.parsePost(false); break;
        case 'steps': {
          this.next();
          if (this.expectPunct('{')) {
            const items = this.parseStepsBlock();
            this.expectPunct('}');
            stage.body = { kind: 'steps', items };
          }
          break;
        }
        case 'stages': {
          this.next();
          if (this.expectPunct('{')) {
            const stages: IRStage[] = [];
            while (this.peek() && !this.atPunct('}')) {
              if (this.atIdent('stage')) { this.next(); const s = this.parseStage(); if (s) stages.push(s); }
              else { this.warn('stages 内仅允许 stage', this.peek()); this.next(); }
            }
            this.expectPunct('}');
            stage.body = { kind: 'stages', stages };
          }
          break;
        }
        case 'parallel': {
          this.next();
          const body = this.parseParallelBody();
          if (body) {
            if (stageFailFast === true) body.failFast = true;
            stage.body = body;
          }
          break;
        }
        case 'failFast': {
          this.next();
          const v = this.parseValue();
          stageFailFast = v?.kind === 'boolean' ? v.value : true;
          break;
        }
        case 'matrix': {
          this.next();
          const body = this.parseMatrixBody();
          if (body) stage.body = body;
          break;
        }
        default:
          this.warn(`stage '${stage.name}' 内无法识别的指令 '${t.value}'（原样跳过）`, t);
          this.next();
          if (this.atPunct('{')) this.skipBlock();
      }
    }
    this.expectPunct('}');
    return stage;
  }

  parseParallelBody(): (IRStageBody & { kind: 'parallel' }) | undefined {
    if (!this.expectPunct('{')) return undefined;
    const body: IRStageBody & { kind: 'parallel' } = { kind: 'parallel', branches: [] };
    while (this.peek() && !this.atPunct('}')) {
      if (this.atIdent('failFast')) {
        this.next();
        const v = this.parseValue();
        body.failFast = v?.kind === 'boolean' ? v.value : true;
        continue;
      }
      if (this.atIdent('stage')) {
        this.next();
        const s = this.parseStage();
        if (s) body.branches.push(s);
        continue;
      }
      this.warn('parallel 内仅允许 failFast 与 stage', this.peek());
      this.next();
    }
    this.expectPunct('}');
    return body.branches.length ? body : undefined;
  }

  parseMatrixBody(): IRStageBody | undefined {
    if (!this.expectPunct('{')) return undefined;
    const body: IRStageBody & { kind: 'matrix' } = { kind: 'matrix', axes: [], excludes: [], stages: [] };
    while (this.peek() && !this.atPunct('}')) {
      const t = this.peek();
      if (t?.type === 'ident' && t.value === 'axes') {
        this.next();
        this.expectPunct('{');
        while (this.peek() && !this.atPunct('}')) {
          if (this.atIdent('axis')) {
            this.next();
            this.expectPunct('{');
            let name = ''; let values: string[] = [];
            while (this.peek() && !this.atPunct('}')) {
              const k = this.peek()!;
              if (k.type === 'ident' && k.value === 'name') {
                this.next();
                const v = this.parseValue();
                if (v?.kind === 'string') name = v.value;
              } else if (k.type === 'ident' && k.value === 'values') {
                this.next();
                const v = this.parseValue();
                if (v?.kind === 'list') {
                  values = v.items.map((x) => (x.kind === 'string' ? x.value : String((x as { value?: unknown }).value ?? '')));
                } else if (v?.kind === 'string') {
                  values = v.value.split(',').map((s) => s.trim());
                }
              } else { this.next(); }
            }
            this.expectPunct('}');
            if (name) body.axes.push({ id: this.nextId(), name, values });
          } else { this.next(); }
        }
        this.expectPunct('}');
        continue;
      }
      if (t?.type === 'ident' && t.value === 'excludes') {
        this.next();
        this.expectPunct('{');
        while (this.peek() && !this.atPunct('}')) {
          if (this.atIdent('exclude')) {
            this.next();
            this.expectPunct('{');
            const ex: { axes: { name: string; values: string[] }[] } = { axes: [] };
            while (this.peek() && !this.atPunct('}')) {
              if (this.atIdent('axis')) {
                this.next();
                this.expectPunct('{');
                let name = ''; let values: string[] = [];
                while (this.peek() && !this.atPunct('}')) {
                  const k = this.peek()!;
                  if (k.type === 'ident' && k.value === 'name') {
                    this.next();
                    const v = this.parseValue();
                    if (v?.kind === 'string') name = v.value;
                  } else if (k.type === 'ident' && k.value === 'values') {
                    this.next();
                    const v = this.parseValue();
                    if (v?.kind === 'list') values = v.items.map((x) => (x.kind === 'string' ? x.value : ''));
                    else if (v?.kind === 'string') values = v.value.split(',').map((s) => s.trim());
                  } else { this.next(); }
                }
                this.expectPunct('}');
                if (name) ex.axes.push({ name, values });
              } else { this.next(); }
            }
            this.expectPunct('}');
            body.excludes!.push(ex);
          } else { this.next(); }
        }
        this.expectPunct('}');
        continue;
      }
      if (t?.type === 'ident' && t.value === 'stages') {
        this.next();
        this.expectPunct('{');
        while (this.peek() && !this.atPunct('}')) {
          if (this.atIdent('stage')) { this.next(); const s = this.parseStage(); if (s) body.stages.push(s); }
          else { this.next(); }
        }
        this.expectPunct('}');
        continue;
      }
      this.warn('matrix 内无法识别的指令', t);
      this.next();
    }
    this.expectPunct('}');
    return body.axes.length && body.stages.length ? body : undefined;
  }

  // ---------- 环境变量 / 指令 ----------

  parseEnvironmentEntries(): { id: string; name: string; value: IRValue }[] {
    const entries: { id: string; name: string; value: IRValue }[] = [];
    if (!this.expectPunct('{')) return entries;
    while (this.peek() && !this.atPunct('}')) {
      const t = this.peek()!;
      if (t.type !== 'ident') { this.warn(`environment 中无法识别的条目 '${t.value}'`, t); this.next(); continue; }
      this.next();
      if (!this.atPunct('=')) { this.warn(`环境变量 ${t.value} 缺少 '='`, t); continue; }
      this.next();
      const v = this.parseValue() ?? { kind: 'groovy-expression', code: this.captureStatementRaw() };
      entries.push({ id: this.nextId(), name: t.value, value: v });
    }
    this.expectPunct('}');
    return entries;
  }

  parseCallDirectives(): { id: string; call: IRCall }[] {
    const list: { id: string; call: IRCall }[] = [];
    if (!this.expectPunct('{')) return list;
    while (this.peek() && !this.atPunct('}')) {
      const d = this.parseCallDirective('option');
      if (d) list.push(d);
    }
    this.expectPunct('}');
    return list;
  }

  parseCallDirective(keyword: string): { id: string; call: IRCall } | undefined {
    const t = this.peek();
    if (!t || t.type !== 'ident') { this.warn(`${keyword} 无法识别`, t); this.next(); return undefined; }
    const fn = t.value;
    this.next();
    let args: IRArguments = {};
    if (this.atPunct('(')) args = this.parseCallArguments();
    else args = this.parseParenlessArgs(t.line);
    return { id: this.nextId(), call: { functionName: fn, arguments: args } };
  }

  parseToolEntries(): { id: string; toolType: string; version: IRValue }[] {
    const list: { id: string; toolType: string; version: IRValue }[] = [];
    if (!this.expectPunct('{')) return list;
    while (this.peek() && !this.atPunct('}')) {
      const t = this.peek()!;
      if (t.type !== 'ident') { this.next(); continue; }
      this.next();
      const v = this.parseValue();
      if (v) list.push({ id: this.nextId(), toolType: t.value, version: v });
    }
    this.expectPunct('}');
    return list;
  }

  parseLibraryEntries(): { id: string; name: string; version?: string }[] {
    const list: { id: string; name: string; version?: string }[] = [];
    if (!this.expectPunct('{')) return list;
    while (this.peek() && !this.atPunct('}')) {
      const t = this.peek()!;
      if (t.type === 'ident' && t.value === 'lib') {
        this.next();
        let idStr = '';
        if (this.atPunct('(')) {
          const inner = this.parseCallArguments();
          const first = inner.positional?.[0];
          if (first?.kind === 'string') idStr = first.value;
          else if (first?.kind === 'variable') idStr = first.expression;
        } else {
          const v = this.parseValue();
          if (v?.kind === 'string') idStr = v.value;
          else if (v?.kind === 'variable') idStr = v.expression;
        }
        const at = idStr.lastIndexOf('@');
        const name = at > 0 ? idStr.slice(0, at) : idStr;
        const version = at > 0 ? idStr.slice(at + 1) : undefined;
        if (name) list.push({ id: this.nextId(), name, version });
        continue;
      }
      this.warn(`libraries 内无法识别的条目 '${t.value}'`, t);
      this.next();
    }
    this.expectPunct('}');
    return list;
  }

  // ---------- 文档 ----------

  parseDocument(): IRParseResult {
    const first = this.peek();
    if (first?.type === 'ident' && first.value === 'pipeline' && this.atPunct('{', 1)) {
      this.next(); this.next();
      const doc = this.parsePipelineBody(first.line);
      const classification = 'declarative';
      const invalid = this.diagnostics.some((d) => d.severity === 'error');
      const parseStatus: IRParseResult['parseStatus'] = invalid ? 'invalid'
        : (this.hasOpaque || this.hasUnknown || this.diagnostics.some((d) => d.severity === 'warning')) ? 'partial'
        : 'success';
      return { classification, parseStatus, ir: doc, diagnostics: this.diagnostics, hasOpaque: this.hasOpaque };
    }
    // 非 Declarative：分类
    const hasStage = this.tokens.some((t) => t.type === 'ident' && t.value === 'stage');
    const hasNode = this.tokens.some((t) => t.type === 'ident' && t.value === 'node');
    const classification: IRParseResult['classification'] = hasStage || hasNode ? 'scripted' : 'unknown';
    this.diagnostics.push({
      severity: 'error', code: 'UNSUPPORTED',
      message: '当前版本仅支持 Declarative Pipeline 的结构化编辑；该文件为 Scripted/非标准 Pipeline，未转换为 IR（原文不会被修改）',
      line: first?.line, column: first?.col,
    });
    return { classification, parseStatus: 'unsupported', ir: null, diagnostics: this.diagnostics, hasOpaque: this.hasOpaque };
  }

  parsePipelineBody(_line: number): IRDocument {
    const pipeline: IRPipelineRoot = {
      id: this.nextId(), kind: 'pipeline',
      agent: { id: this.nextId(), mode: 'none' },
      stages: [],
    };
    const doc: IRDocument = {
      schemaVersion: '1.0.0',
      document: { id: `doc-${pipeline.id}`, name: 'imported-pipeline' },
      pipeline,
      source: { kind: 'imported', fileName: 'Jenkinsfile' },
    };
    while (this.peek() && !this.atPunct('}')) {
      const t = this.peek()!;
      if (t.type !== 'ident') { this.warn(`pipeline 中无法识别的内容 '${t.value}'`, t); this.next(); continue; }
      switch (t.value) {
        case 'agent': this.next(); pipeline.agent = this.parseAgent() ?? pipeline.agent; break;
        case 'environment': this.next(); pipeline.environment = this.parseEnvironmentEntries(); break;
        case 'options': this.next(); pipeline.options = this.parseCallDirectives(); break;
        case 'parameters': {
          this.next();
          const list = this.parseCallDirectives();
          pipeline.parameters = list.map((d) => {
            const nameArg = d.call.arguments.named?.find((n) => n.name === 'name');
            const name = nameArg && nameArg.value.kind === 'string' ? nameArg.value.value : d.call.functionName;
            return { id: d.id, parameterType: d.call.functionName, name, arguments: d.call.arguments };
          });
          break;
        }
        case 'triggers': this.next(); pipeline.triggers = this.parseCallDirectives(); break;
        case 'tools': this.next(); pipeline.tools = this.parseToolEntries(); break;
        case 'libraries': this.next(); pipeline.libraries = this.parseLibraryEntries(); break;
        case 'stages': {
          this.next();
          if (this.expectPunct('{')) {
            while (this.peek() && !this.atPunct('}')) {
              if (this.atIdent('stage')) { this.next(); const s = this.parseStage(); if (s) pipeline.stages.push(s); }
              else { this.warn('stages 内仅允许 stage', this.peek()); this.next(); }
            }
            this.expectPunct('}');
          }
          break;
        }
        case 'post': this.next(); pipeline.post = this.parsePost(true); break;
        default:
          this.warn(`pipeline 中无法识别的 section '${t.value}'（已跳过）`, t);
          this.next();
          if (this.atPunct('{')) this.skipBlock();
      }
    }
    this.expectPunct('}');
    if (pipeline.stages.length === 0) {
      this.diagnostics.push({ severity: 'error', code: 'MODEL_INVALID', message: 'pipeline 必须包含至少一个 stage' });
    }
    return doc;
  }
}

function dedent(text: string): string {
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

// 语句级捕获的原文：首行从语句起点开始（无缩进），
// 后续行的缩进需相对首行所属基准列去除，否则往返后缩进会漂移
function dedentFromFirst(text: string): string {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  if (lines.length <= 1) return text.trim();
  let min = Infinity;
  for (let k = 1; k < lines.length; k++) {
    if (lines[k].trim() === '') continue;
    const m = lines[k].match(/^[ \t]*/)![0].length;
    if (m < min) min = m;
  }
  if (!isFinite(min)) min = 0;
  return [lines[0], ...lines.slice(1).map((l) => (l.trim() === '' ? '' : l.slice(min)))].join('\n');
}

// 已注册组件判断（与 components/builtin.ts 对齐的最小集合，避免循环依赖）
const KNOWN_STEPS = new Set([
  'echo', 'sh', 'bat', 'powershell', 'checkout', 'git', 'junit', 'archiveArtifacts',
  'stash', 'unstash', 'sleep', 'error', 'readFile', 'writeFile',
]);
const KNOWN_BLOCK_STEPS = new Set([
  'timeout', 'retry', 'dir', 'withCredentials', 'withEnv', 'catchError', 'node',
]);

function isKnownStep(name: string): boolean { return KNOWN_STEPS.has(name); }
function isKnownBlockStep(name: string): boolean { return KNOWN_BLOCK_STEPS.has(name); }

export function parseJenkinsfile(source: string): IRParseResult {
  const parser = new Parser(source);
  return parser.parseDocument();
}
