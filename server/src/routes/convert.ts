import { Router, type Request, type Response } from 'express';
import { parseJenkinsfile } from '../parser/parser.js';
import { generateJenkinsfile } from '../generator/generate.js';
import { normalizeIR } from '../ir/normalize.js';
import { validateWithLinter } from '../jenkins/client.js';
import type { IRDocument, IRPipeline } from '../ir/types.js';

export const convertRouter = Router();

// 兼容两种请求体：完整 IR 文档 { document, pipeline } 或仅 pipeline 节点（自动包 envelope）
function extractDocument(ir: unknown): IRDocument | null {
  if (!ir || typeof ir !== 'object') return null;
  const obj = ir as { schemaVersion?: string; document?: IRDocument['document']; pipeline?: { kind?: string }; kind?: string };
  if (obj.pipeline?.kind === 'pipeline') {
    return {
      schemaVersion: '1.0.0',
      document: obj.document ?? { id: 'ad-hoc', name: 'ad-hoc' },
      pipeline: obj.pipeline as IRPipeline,
    };
  }
  if (obj.kind === 'pipeline') {
    return { schemaVersion: '1.0.0', document: { id: 'ad-hoc', name: 'ad-hoc' }, pipeline: ir as IRPipeline };
  }
  return null;
}

// POST /api/convert/generate —— IR → Jenkinsfile
convertRouter.post('/generate', (req, res) => {
  const doc = extractDocument(req.body?.ir);
  if (!doc) {
    return res.status(400).json({ error: '请求体需为 { "ir": { "pipeline": { "kind": "pipeline", ... } } } 或 { "ir": { "kind": "pipeline", ... } }' });
  }
  try {
    const jenkinsfile = generateJenkinsfile(doc);
    return res.json({ jenkinsfile, diagnostics: [] });
  } catch (err) {
    return res.status(422).json({ error: `IR 生成 Jenkinsfile 失败: ${(err as Error).message}` });
  }
});

// POST /api/convert/parse —— Jenkinsfile → IR（含诊断信息）
convertRouter.post('/parse', (req, res) => {
  const source: string | undefined = req.body?.jenkinsfile;
  if (typeof source !== 'string') {
    return res.status(400).json({ error: '请求体需为 { "jenkinsfile": "pipeline { ... }" }' });
  }
  const result = parseJenkinsfile(source);
  return res.json({
    ir: result.ir ?? null,
    normalized: result.ir ? normalizeIR(result.ir) : null,
    diagnostics: result.diagnostics,
    hasOpaque: result.hasOpaque,
  });
});

// POST /api/validate —— 本地结构校验 + Jenkins 官方 Linter 双重校验
export async function validateHandler(req: Request, res: Response) {
  const jenkinsfile: string | undefined = req.body?.jenkinsfile;
  if (typeof jenkinsfile !== 'string') {
    return res.status(400).json({ error: '请求体需为 { "jenkinsfile": "..." }' });
  }
  // 1) 本地解析校验（快速反馈）
  const parsed = parseJenkinsfile(jenkinsfile);
  const localErrors = parsed.diagnostics
    .filter((d) => d.severity === 'error')
    .map((d) => ({ line: d.line, message: d.message }));
  const localWarnings = parsed.diagnostics
    .filter((d) => d.severity === 'warning')
    .map((d) => ({ line: d.line, message: d.message }));
  // 2) Jenkins Linter（官方语法校验，可选）
  const jenkins = await validateWithLinter(jenkinsfile);
  return res.json({
    local: { parseable: !!parsed.ir, errors: localErrors, warnings: localWarnings },
    jenkins,
    valid: !!parsed.ir && localErrors.length === 0 && (jenkins.valid === true || jenkins.valid === null),
  });
}

convertRouter.post('/validate', validateHandler);
