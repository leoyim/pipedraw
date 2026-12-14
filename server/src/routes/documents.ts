import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { getPool } from '../db/index.js';
import { generateJenkinsfile } from '../generator/generate.js';
import type { IRDocument, IRPipeline } from '../ir/types.js';

export const documentsRouter = Router();

// 兼容完整 IR 文档 { document, pipeline } 或仅 pipeline 节点（自动包 envelope）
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

interface DocRow {
  id: string; name: string; description: string | null;
  ir_json: string; jenkinsfile: string; revision: number;
  created_at: Date; updated_at: Date;
}

function toSummary(r: DocRow) {
  return {
    id: r.id, name: r.name, description: r.description,
    revision: r.revision,
    createdAt: r.created_at, updatedAt: r.updated_at,
  };
}

function toDetail(r: DocRow) {
  return {
    ...toSummary(r),
    // 存储层 ir_json 为 pipeline 根节点；回读时补齐 IRDocument envelope
    ir: { schemaVersion: '1.0.0', document: { id: r.id, name: r.name }, pipeline: JSON.parse(r.ir_json) },
    jenkinsfile: r.jenkinsfile,
  };
}

// GET /api/documents —— 文档列表
documentsRouter.get('/', async (_req, res) => {
  try {
    const pool = getPool();
    const [rows] = await pool.query(
      'SELECT id, name, description, ir_json, jenkinsfile, revision, created_at, updated_at FROM pipeline_document ORDER BY updated_at DESC',
    );
    res.json({ total: (rows as DocRow[]).length, documents: (rows as DocRow[]).map(toSummary) });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// GET /api/documents/:id —— 文档详情（含 IR 与 Jenkinsfile）
documentsRouter.get('/:id', async (req, res) => {
  try {
    const pool = getPool();
    const [rows] = await pool.query(
      'SELECT id, name, description, ir_json, jenkinsfile, revision, created_at, updated_at FROM pipeline_document WHERE id = ?',
      [req.params.id],
    );
    const row = (rows as DocRow[])[0];
    if (!row) return res.status(404).json({ error: '文档不存在' });
    return res.json(toDetail(row));
  } catch (err) {
    return res.status(500).json({ error: (err as Error).message });
  }
});

// POST /api/documents —— 新建文档
documentsRouter.post('/', async (req, res) => {
  try {
    const pool = getPool();
    const { name, description, ir } = req.body ?? {};
    if (!name || typeof name !== 'string') return res.status(400).json({ error: 'name 必填' });
    const doc = extractDocument(ir);
    if (!doc) return res.status(400).json({ error: 'ir 必须为 kind=pipeline 的 IR 文档' });
    const jenkinsfile = generateJenkinsfile(doc);
    const id = randomUUID();
    await pool.query(
      'INSERT INTO pipeline_document (id, name, description, ir_json, jenkinsfile, revision) VALUES (?, ?, ?, ?, ?, 1)',
      [id, name, description ?? null, JSON.stringify(doc.pipeline), jenkinsfile],
    );
    await pool.query(
      'INSERT INTO pipeline_revision (document_id, revision, ir_json, jenkinsfile, comment) VALUES (?, 1, ?, ?, ?)',
      [id, JSON.stringify(ir), jenkinsfile, '初始版本'],
    );
    const [rows] = await pool.query('SELECT * FROM pipeline_document WHERE id = ?', [id]);
    return res.status(201).json(toDetail((rows as DocRow[])[0]));
  } catch (err) {
    return res.status(500).json({ error: (err as Error).message });
  }
});

// PUT /api/documents/:id —— 更新文档（ir / name / description）
// ir 有实际差异（生成的 Jenkinsfile 变化）才新增 revision；无差异仅更新基础信息并返回 changed: false
documentsRouter.put('/:id', async (req, res) => {
  try {
    const pool = getPool();
    const { name, description, ir, comment } = req.body ?? {};
    const [rows] = await pool.query(
      'SELECT id, name, description, ir_json, jenkinsfile, revision, created_at, updated_at FROM pipeline_document WHERE id = ?',
      [req.params.id],
    );
    const row = (rows as DocRow[])[0];
    if (!row) return res.status(404).json({ error: '文档不存在' });

    let jenkinsfile = row.jenkinsfile;
    let irJson = row.ir_json;
    let newRevision = row.revision;
    let changed = false;
    if (ir) {
      const doc = extractDocument(ir);
      if (!doc) return res.status(400).json({ error: 'ir 必须为 kind=pipeline 的 IR 文档' });
      jenkinsfile = generateJenkinsfile(doc);
      irJson = JSON.stringify(doc.pipeline);
      // 实际差异判定：生成的 Jenkinsfile 与库中现有版本逐字比较
      if (jenkinsfile !== row.jenkinsfile) {
        changed = true;
        newRevision = row.revision + 1;
        await pool.query(
          'INSERT INTO pipeline_revision (document_id, revision, ir_json, jenkinsfile, comment) VALUES (?, ?, ?, ?, ?)',
          [row.id, newRevision, JSON.stringify(ir), jenkinsfile, comment ?? `修订 ${newRevision}`],
        );
      }
    }
    await pool.query(
      'UPDATE pipeline_document SET name = ?, description = ?, ir_json = ?, jenkinsfile = ?, revision = ? WHERE id = ?',
      [name ?? row.name, description ?? row.description, irJson, jenkinsfile, newRevision, row.id],
    );
    const [updated] = await pool.query('SELECT * FROM pipeline_document WHERE id = ?', [row.id]);
    return res.json({ ...toDetail((updated as DocRow[])[0]), changed });
  } catch (err) {
    return res.status(500).json({ error: (err as Error).message });
  }
});

// GET /api/documents/:id/revisions —— 版本历史
documentsRouter.get('/:id/revisions', async (req, res) => {
  try {
    const pool = getPool();
    const [rows] = await pool.query(
      'SELECT revision, comment, jenkinsfile, created_at FROM pipeline_revision WHERE document_id = ? ORDER BY revision DESC',
      [req.params.id],
    );
    res.json({ revisions: rows });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// GET /api/documents/:id/revisions/:rev —— 指定版本快照
documentsRouter.get('/:id/revisions/:rev', async (req, res) => {
  try {
    const pool = getPool();
    const [rows] = await pool.query(
      'SELECT ir_json, jenkinsfile, comment, created_at FROM pipeline_revision WHERE document_id = ? AND revision = ?',
      [req.params.id, Number(req.params.rev)],
    );
    const r = (rows as { ir_json: string; jenkinsfile: string; comment: string; created_at: Date }[])[0];
    if (!r) return res.status(404).json({ error: '版本不存在' });
    return res.json({ ir: JSON.parse(r.ir_json), jenkinsfile: r.jenkinsfile, comment: r.comment, createdAt: r.created_at });
  } catch (err) {
    return res.status(500).json({ error: (err as Error).message });
  }
});

// DELETE /api/documents/:id
documentsRouter.delete('/:id', async (req, res) => {
  try {
    const pool = getPool();
    const [result] = await pool.query('DELETE FROM pipeline_document WHERE id = ?', [req.params.id]);
    const affected = (result as { affectedRows: number }).affectedRows;
    if (affected === 0) return res.status(404).json({ error: '文档不存在' });
    return res.json({ deleted: true });
  } catch (err) {
    return res.status(500).json({ error: (err as Error).message });
  }
});
