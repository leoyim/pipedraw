// Jenkins Declarative Linter 代理 —— 调用本地 Controller 的官方端点
// POST /pipeline-model-converter/validate （multipart，jenkinsfile=@file）
// 只读校验，不执行 Jenkinsfile、不修改 Job。
import { randomUUID } from 'node:crypto';

export interface LinterResult {
  executed: boolean;
  valid: boolean | null;
  errors: { line?: number; message: string }[];
  warnings: { line?: number; message: string }[];
  raw?: string;
}

interface JenkinsConfig {
  baseUrl: string;
  username?: string;
  apiToken?: string;
}

export function getJenkinsConfig(): JenkinsConfig {
  return {
    baseUrl: (process.env.JENKINS_URL || 'http://localhost:8080').replace(/\/$/, ''),
    username: process.env.JENKINS_USER || '',
    apiToken: process.env.JENKINS_TOKEN || '',
  };
}

async function buildMultipart(fields: Record<string, string>): Promise<{ body: Uint8Array; boundary: string }> {
  const boundary = `----JenkinsCiVisual${randomUUID()}`;
  const parts: Buffer[] = [];
  for (const [name, value] of Object.entries(fields)) {
    parts.push(Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`,
      'utf8',
    ));
  }
  parts.push(Buffer.from(`--${boundary}--\r\n`, 'utf8'));
  return { body: new Uint8Array(Buffer.concat(parts)), boundary };
}

async function getCrumb(cfg: JenkinsConfig): Promise<{ header: string; value: string } | null> {
  try {
    const auth = cfg.username && cfg.apiToken
      ? `Basic ${Buffer.from(`${cfg.username}:${cfg.apiToken}`).toString('base64')}` : undefined;
    const res = await fetch(`${cfg.baseUrl}/crumbIssuer/api/json`, {
      headers: auth ? { Authorization: auth } : {},
    });
    if (!res.ok) return null;
    const data = await res.json() as { crumbRequestField?: string; crumb?: string };
    if (data.crumbRequestField && data.crumb) return { header: data.crumbRequestField, value: data.crumb };
    return null;
  } catch {
    return null;
  }
}

export async function validateWithLinter(jenkinsfile: string): Promise<LinterResult> {
  const cfg = getJenkinsConfig();
  try {
    const { body, boundary } = await buildMultipart({ jenkinsfile });
    const headers: Record<string, string> = {
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
    };
    if (cfg.username && cfg.apiToken) {
      headers.Authorization = `Basic ${Buffer.from(`${cfg.username}:${cfg.apiToken}`).toString('base64')}`;
    }
    const crumb = await getCrumb(cfg);
    if (crumb) headers[crumb.header] = crumb.value;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    const res = await fetch(`${cfg.baseUrl}/pipeline-model-converter/validate`, {
      method: 'POST',
      headers,
      body: body as unknown as BodyInit,
      signal: controller.signal,
    });
    clearTimeout(timer);
    const text = await res.text();
    if (!res.ok) {
      return {
        executed: false, valid: null,
        errors: [{ message: `Jenkins Linter 调用失败: HTTP ${res.status}` }],
        warnings: [], raw: text.slice(0, 2000),
      };
    }
    return parseLinterHtml(text);
  } catch (err) {
    return {
      executed: false, valid: null,
      errors: [{ message: `无法连接 Jenkins Controller (${cfg.baseUrl}): ${(err as Error).message}` }],
      warnings: [],
    };
  }
}

// Linter 响应有两种形态：
// 1) 纯文本: "Errors encountered validating Jenkinsfile:\nWorkflowScript: 23: ... @ line 23, column 24.\n..."
//    成功时: "Jenkinsfile successfully validated."（可附带 Warnings encountered）
// 2) HTML 片段: <ul>Errors</ul><ul>Warnings</ul>（旧版本）
function parseLinterHtml(html: string): LinterResult {
  // —— 纯文本格式 ——
  const text = html.replace(/<[^>]+>/g, '');
  if (!text.includes('<ul>') && (text.includes('Errors encountered') || text.includes('Warnings encountered'))) {
    const errors: { line?: number; message: string }[] = [];
    const warnings: { line?: number; message: string }[] = [];
    const grabText = (label: string, nextLabel: string): string[] => {
      const start = text.indexOf(label);
      if (start === -1) return [];
      const end = nextLabel ? text.indexOf(nextLabel, start + label.length) : -1;
      const seg = text.slice(start + label.length, end === -1 ? undefined : end);
      const raw = seg.split('\n').map((l) => l.trim()).filter(
        (l) => l.length > 0 && !/^@ line/.test(l) && !/^\^/.test(l),
      );
      // 错误条目形如 "WorkflowScript: 23: ... @ line 23, column 24."；其余行是源码上下文片段，剔除
      const items = raw.filter((l) => /WorkflowScript:\s*\d+/.test(l) || /Could not (parse|convert)/i.test(l));
      return items.length > 0 ? items : raw;
    };
    for (const e of grabText('Errors encountered validating Jenkinsfile:', 'Warnings encountered')) {
      const lm = e.match(/line (\d+)/i);
      errors.push({ message: e, line: lm ? Number(lm[1]) : undefined });
    }
    for (const w of grabText('Warnings encountered validating Jenkinsfile:', '')) {
      const lm = w.match(/line (\d+)/i);
      warnings.push({ message: w, line: lm ? Number(lm[1]) : undefined });
    }
    const valid = text.includes('Jenkinsfile successfully validated.') && errors.length === 0;
    return { executed: true, valid, errors, warnings, raw: text.slice(0, 2000) };
  }
  // —— HTML 格式 ——
  const errors: { line?: number; message: string }[] = [];
  const warnings: { line?: number; message: string }[] = [];
  const grab = (label: string): string[] => {
    const idx = html.indexOf(label);
    if (idx === -1) return [];
    const ulStart = html.indexOf('<ul>', idx);
    if (ulStart === -1) return [];
    const ulEnd = html.indexOf('</ul>', ulStart);
    const segment = html.slice(ulStart + 4, ulEnd === -1 ? html.length : ulEnd);
    const items: string[] = [];
    const re = /<li>([\s\S]*?)<\/li>/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(segment)) !== null) {
      items.push(m[1].replace(/<[^>]+>/g, '').trim());
    }
    return items;
  };
  for (const e of grab('Errors:')) {
    const lm = e.match(/line (\d+)/i);
    errors.push({ message: e, line: lm ? Number(lm[1]) : undefined });
  }
  for (const w of grab('Warnings:')) {
    const lm = w.match(/line (\d+)/i);
    warnings.push({ message: w, line: lm ? Number(lm[1]) : undefined });
  }
  const valid = html.includes('Jenkinsfile successfully validated.') && errors.length === 0;
  return { executed: true, valid, errors, warnings, raw: html.slice(0, 2000) };
}

export async function getJenkinsStatus(): Promise<{
  reachable: boolean; version: string | null; baseUrl: string;
}> {
  const cfg = getJenkinsConfig();
  try {
    const headers: Record<string, string> = {};
    if (cfg.username && cfg.apiToken) {
      headers.Authorization = `Basic ${Buffer.from(`${cfg.username}:${cfg.apiToken}`).toString('base64')}`;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(`${cfg.baseUrl}/api/json?tree=version`, { headers, signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return { reachable: true, version: null, baseUrl: cfg.baseUrl };
    const data = await res.json() as { version?: string };
    return { reachable: true, version: data.version ?? null, baseUrl: cfg.baseUrl };
  } catch {
    return { reachable: false, version: null, baseUrl: cfg.baseUrl };
  }
}
