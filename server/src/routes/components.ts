import { Router } from 'express';
import { getPool } from '../db/index.js';
import { builtinComponents, type ComponentDefinition } from '../components/builtin.js';

export const componentsRouter = Router();

// GET /api/components —— 组件库列表（内置组件优先，DB 中启用的 organization 组件合并）
componentsRouter.get('/', async (_req, res) => {
  try {
    const pool = getPool();
    const [rows] = await pool.query(
      `SELECT id, version, kind, display_name, category, origin, definition_json
       FROM component_definition WHERE enabled = 1`,
    );
    const fromDb = (rows as { id: string; origin: string; definition_json: string }[]).map((r) => ({
      ...JSON.parse(r.definition_json),
      origin: r.origin,
    }));
    // 内置组件以内存版本为准（保证与解析/生成引擎同步）
    const builtinIds = new Set(builtinComponents.map((c) => c.id));
    const merged: (ComponentDefinition & { origin: string })[] = [
      ...builtinComponents.map((c) => ({ ...c, origin: 'builtin' })),
      ...fromDb.filter((c) => !builtinIds.has(c.id)),
    ];
    res.json({ total: merged.length, components: merged });
  } catch (err) {
    // DB 不可用时降级返回内置组件
    res.json({
      total: builtinComponents.length,
      components: builtinComponents.map((c) => ({ ...c, origin: 'builtin' })),
      degraded: (err as Error).message,
    });
  }
});

// GET /api/components/:id —— 单个组件定义
componentsRouter.get('/:id', async (req, res) => {
  const builtin = builtinComponents.find((c) => c.id === req.params.id);
  if (builtin) return res.json({ ...builtin, origin: 'builtin' });
  try {
    const pool = getPool();
    const [rows] = await pool.query(
      'SELECT definition_json FROM component_definition WHERE id = ? AND enabled = 1',
      [req.params.id],
    );
    const row = (rows as { definition_json: string }[])[0];
    if (!row) return res.status(404).json({ error: '组件不存在' });
    return res.json(JSON.parse(row.definition_json));
  } catch (err) {
    return res.status(500).json({ error: (err as Error).message });
  }
});
