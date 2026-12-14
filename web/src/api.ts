// 后端 API 封装
export interface ComponentDefinition {
  protocolVersion: string;
  id: string;
  version: string;
  displayName: string;
  description?: string;
  category: string[];
  kind: string;
  dsl: { dialect: string; invocation: string; functionName: string; aliases?: string[]; blockArgument?: string };
  parameters: ComponentParam[];
  placement: { allowedParentKinds: string[] };
  parser: { strategy: string; roundTrip: string };
  generator: { strategy: string; defaultQuote?: string };
  support: { discoverable: boolean; visualEditable: boolean; parse: boolean; generate: boolean; notes?: string };
  ui?: { colorToken?: string; group?: string; sortOrder?: number; badge?: string };
}

export interface ComponentParam {
  name: string;
  label: string;
  description?: string;
  valueType: string;
  required: boolean;
  defaultValue?: unknown;
  enumValues?: { label: string; value: unknown }[];
  ui?: { control?: string; placeholder?: string; helpText?: string; rows?: number; order?: number; advanced?: boolean };
}

async function req<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: init?.body ? { 'Content-Type': 'application/json' } : undefined,
  });
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try { msg = (await res.json()).error ?? msg; } catch { /* ignore */ }
    throw new Error(msg);
  }
  return res.json();
}

export const api = {
  components: () => req<{ components: ComponentDefinition[] }>('/api/components'),
  health: () => req<{ status: string; jenkins: { reachable: boolean; version: string | null } }>('/api/health'),
  generate: (ir: unknown) => req<{ jenkinsfile: string }>('/api/convert/generate', { method: 'POST', body: JSON.stringify({ ir }) }),
  parse: (jenkinsfile: string) => req<{ ir: unknown; diagnostics: { severity: string; message: string; line?: number }[]; hasOpaque: boolean }>(
    '/api/convert/parse', { method: 'POST', body: JSON.stringify({ jenkinsfile }) },
  ),
  validate: (jenkinsfile: string) => req<{
    valid: boolean;
    local: { parseable: boolean; errors: { line?: number; message: string }[]; warnings: { line?: number; message: string }[] };
    jenkins: { executed: boolean; valid: boolean | null; errors: { line?: number; message: string }[]; warnings: { line?: number; message: string }[] };
  }>('/api/validate', { method: 'POST', body: JSON.stringify({ jenkinsfile }) }),
  listDocuments: () => req<{ documents: { id: string; name: string; revision: number; updatedAt: string }[] }>('/api/documents'),
  createDocument: (name: string, ir: unknown) => req<{ id: string; name: string; revision: number; jenkinsfile: string }>('/api/documents', { method: 'POST', body: JSON.stringify({ name, ir }) }),
  updateDocument: (id: string, payload: { name?: string; ir?: unknown; comment?: string }) =>
    req<{ id: string; revision: number; jenkinsfile: string; changed: boolean }>(`/api/documents/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  getDocument: (id: string) => req<{ id: string; name: string; ir: unknown; jenkinsfile: string; revision: number }>(`/api/documents/${id}`),
};
