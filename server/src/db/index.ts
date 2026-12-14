import mysql from 'mysql2/promise';
import { builtinComponents } from '../components/builtin.js';

let pool: mysql.Pool | null = null;

export function getPool(): mysql.Pool {
  if (!pool) {
    pool = mysql.createPool({
      host: process.env.DB_HOST || 'localhost',
      port: Number(process.env.DB_PORT || 3306),
      user: process.env.DB_USER || 'root',
      password: process.env.DB_PASSWORD || '',
      database: process.env.DB_NAME || 'jenkins_ci_visual',
      waitForConnections: true,
      connectionLimit: 10,
      charset: 'utf8mb4_unicode_ci',
    });
  }
  return pool;
}

export async function initDb(): Promise<void> {
  const p = getPool();
    await p.query(`CREATE TABLE IF NOT EXISTS pipeline_document (
    id VARCHAR(36) NOT NULL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    description TEXT NULL,
    ir_json LONGTEXT NOT NULL,
    jenkinsfile MEDIUMTEXT NOT NULL,
    revision INT NOT NULL DEFAULT 1,
    source_hash CHAR(64) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  await p.query(`CREATE TABLE IF NOT EXISTS pipeline_revision (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    document_id VARCHAR(36) NOT NULL,
    revision INT NOT NULL,
    ir_json LONGTEXT NOT NULL,
    jenkinsfile MEDIUMTEXT NOT NULL,
    comment VARCHAR(500) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY idx_rev_doc (document_id, revision),
    CONSTRAINT fk_rev_doc FOREIGN KEY (document_id) REFERENCES pipeline_document(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  await p.query(`CREATE TABLE IF NOT EXISTS component_definition (
    id VARCHAR(128) NOT NULL PRIMARY KEY,
    version VARCHAR(16) NOT NULL,
    kind VARCHAR(24) NOT NULL,
    display_name VARCHAR(255) NOT NULL,
    category VARCHAR(64) NOT NULL,
    origin ENUM('builtin','jenkins-plugin','organization') NOT NULL DEFAULT 'builtin',
    definition_json LONGTEXT NOT NULL,
    enabled TINYINT NOT NULL DEFAULT 1,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  // 幂等 seed 内置组件
  for (const c of builtinComponents) {
    await p.query(
      `INSERT INTO component_definition (id, version, kind, display_name, category, origin, definition_json, enabled)
       VALUES (?, ?, ?, ?, ?, 'builtin', ?, 1)
       ON DUPLICATE KEY UPDATE version = VALUES(version), definition_json = VALUES(definition_json), enabled = 1`,
      [c.id, c.version, c.kind, c.displayName, c.category[0] ?? '其它', JSON.stringify(c)],
    );
  }
}

export async function closeDb(): Promise<void> {
  if (pool) { await pool.end(); pool = null; }
}
